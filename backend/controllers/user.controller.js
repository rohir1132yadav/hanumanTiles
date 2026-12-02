import sendEmail from '../config/sendEmail.js'
import UserModel from '../models/user.model.js'
import bcryptjs from 'bcryptjs'
import verifyEmailTemplate from '../utils/verifyEmailTemplate.js'
import forgotPasswordTemplate from '../utils/forgotPasswordTemplate.js'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'

const JWT_SECRET = process.env.JWT_SECRET || "hanuman-dev-secret";
const REFRESH_TOKEN_SECRET = process.env.SECRET_KEY_REFRESH_TOKEN || JWT_SECRET;

// ── Helpers ──

function getFrontendUrl(request) {
    if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
    if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;
    const protocol = request.get("x-forwarded-proto") || request.protocol;
    return `${protocol}://${request.get("host")}`;
}

function normalizeRole(role) {
    const normalized = String(role || "").toLowerCase();
    if (normalized === "admin") return "admin";
    if (normalized === "pending") return "pending";
    return "user";
}

function generatedOtp() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

function generatedAccessToken(userId, role) {
    return jwt.sign({ _id: userId, role: normalizeRole(role) }, JWT_SECRET, { expiresIn: "7d" });
}

function generatedRefreshToken(userId) {
    return jwt.sign({ _id: userId }, REFRESH_TOKEN_SECRET, { expiresIn: "30d" });
}

// Same options for setting and clearing cookies, otherwise the browser won't clear them.
function getCookieOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "Lax"
    };
}

function getUserId(request) {
    // auth middleware sets request.user = { _id, role }
    return request?.user?._id;
}

export async function registerUserController(request,response){
    try {
        if (mongoose.connection.readyState !== 1) {
            return response.status(503).json({
                message: "Database is not connected. Please check MongoDB connection.",
                error: true,
                success: false
            })
        }

        const { name, email , password, role, isAdmin } = request.body

        if(!name || !email || !password){
            return response.status(400).json({
                message : "provide email, name, password",
                error : true,
                success : false
            })
        }

        const user = await UserModel.findOne({ email })

        if(user){
            return response.status(400).json({
                message : "Already register email",
                error : true,
                success : false
            })
        }

        const salt = await bcryptjs.genSalt(10)
        const hashPassword = await bcryptjs.hash(password,salt)

        const wantsAdmin = isAdmin === true || normalizeRole(role) === "admin";
        const normalizedRole = wantsAdmin ? "pending" : "user";

        const payload = {
            name,
            email,
            password : hashPassword,
            role: normalizedRole
        }

        const newUser = new UserModel(payload)
        const save = await newUser.save()

        const VerifyEmailUrl = `${getFrontendUrl(request)}/verify-email?code=${save?._id}`

        const verifyEmail = await sendEmail({
            sendTo : email,
            subject : "Verify email from Hanuman Tiles",
            html : verifyEmailTemplate({
                name,
                url : VerifyEmailUrl
            })
        })

        const token = null;
        const frontendRole = normalizeRole(save.role);

        return response.json({
            message : wantsAdmin
                ? "Admin request sent. Wait for approval."
                : "User register successfully",
            error : false,
            success : true,
            token,
            role: frontendRole,
            data: {
                user: save,
                token,
                role: frontendRole
            },
        })

    } catch (error) {
        return response.status(500).json({
            message : error.message || error,
            error : true,
            success : false
        })
    }
}


export async function verifyEmailController(request,response){
    try {
        const { code } = request.body

        if (!code || !mongoose.Types.ObjectId.isValid(code)) {
            return response.status(400).json({
                message : "Invalid code",
                error : true,
                success : false
            })
        }

        const user = await UserModel.findOne({ _id : code})

        if(!user){
            return response.status(400).json({
                message : "Invalid code",
                error : true,
                success : false
            })
        }

        const updateUser = await UserModel.updateOne({ _id : code },{
            verify_email : true
        })

        return response.json({
            message : "Verify email done",
            success : true,
            error : false
        })
    } catch (error) {
        return response.status(500).json({
            message : error.message || error,
            error : true,
            success : false
        })
    }
}

//login controller
export async function loginController(request,response){
    try {
        if (mongoose.connection.readyState !== 1) {
            return response.status(503).json({
                message: "Database is not connected. Please check MongoDB connection.",
                error: true,
                success: false
            })
        }

        const { email , password } = request.body


        if(!email || !password){
            return response.status(400).json({
                message : "provide email, password",
                error : true,
                success : false
            })
        }

        const user = await UserModel.findOne({ email })

        if(!user){
            return response.status(400).json({
                message : "User not register",
                error : true,
                success : false
            })
        }

        if(user.status !== "Active"){
            return response.status(400).json({
                message : "Contact to Admin",
                error : true,
                success : false
            })
        }

        const checkPassword = await bcryptjs.compare(password,user.password)

        if(!checkPassword){
            return response.status(400).json({
                message : "Check your password",
                error : true,
                success : false
            })
        }

        const frontendRole = normalizeRole(user.role)

        if (frontendRole === "pending") {
            return response.status(403).json({
                message: "Admin request is pending approval.",
                error: true,
                success: false
            })
        }

        const token = generatedAccessToken(user._id, frontendRole)
        const refreshTokenValue = generatedRefreshToken(user._id)

        await UserModel.findByIdAndUpdate(user?._id,{
            lastLogin : new Date(),
            refresh_token : refreshTokenValue
        })

        const cookiesOption = getCookieOptions()
        response.cookie('accessToken', token, cookiesOption)
        response.cookie('refreshToken', refreshTokenValue, cookiesOption)

        return response.json({
            message : "Login successfully",
            error : false,
            success : true,
            token,
            role: frontendRole,
            data : {
                token,
                role: frontendRole
            }
        })

    } catch (error) {
        return response.status(500).json({
            message : error.message || error,
            error : true,
            success : false
        })
    }
}

// ── Logout ──
export async function logoutController(request, response) {
    try {
        const userId = getUserId(request);
        if (!userId) {
            return response.status(401).json({
                message: "Not authenticated",
                error: true,
                success: false
            });
        }

        const cookiesOption = getCookieOptions();

        response.clearCookie("accessToken", cookiesOption);
        response.clearCookie("refreshToken", cookiesOption);

        await UserModel.findByIdAndUpdate(userId, {
            refresh_token: ""
        });

        return response.json({
            message: "Logout successfully",
            error: false,
            success: true
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

// ── Upload Avatar (requires multer middleware) ──
export async function uploadAvatar(request, response) {
    try {
        const userId = getUserId(request);
        if (!userId) {
            return response.status(401).json({
                message: "Not authenticated",
                error: true,
                success: false
            });
        }

        if (!request.file) {
            return response.status(400).json({
                message: "No file uploaded. Please select an image.",
                error: true,
                success: false
            });
        }

        // Build the URL to the uploaded file
        const avatarUrl = `/uploads/avatars/${request.file.filename}`;

        const updatedUser = await UserModel.findByIdAndUpdate(
            userId,
            { avatar: avatarUrl },
            { new: true }
        ).select("avatar");

        return response.json({
            message: "Avatar uploaded successfully",
            success: true,
            error: false,
            data: {
                _id: userId,
                avatar: updatedUser?.avatar || avatarUrl
            }
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

// ── Update User Details ──
export async function updateUserDetails(request, response) {
    try {
        const userId = getUserId(request);
        if (!userId) {
            return response.status(401).json({
                message: "Not authenticated",
                error: true,
                success: false
            });
        }

        const { name, email, mobile, password } = request.body;
        const updateFields = {};

        if (name) updateFields.name = name;
        if (email) {
            const normalizedEmail = String(email).toLowerCase().trim();
            const emailTaken = await UserModel.findOne({ email: normalizedEmail, _id: { $ne: userId } });
            if (emailTaken) {
                return response.status(400).json({
                    message: "Email is already used by another account",
                    error: true,
                    success: false
                });
            }
            updateFields.email = normalizedEmail;
        }
        if (mobile) updateFields.mobile = mobile;
        if (password) {
            const salt = await bcryptjs.genSalt(10);
            updateFields.password = await bcryptjs.hash(password, salt);
        }

        const updatedUser = await UserModel.findByIdAndUpdate(userId, updateFields, { new: true })
            .select("-password -refresh_token");

        return response.json({
            message: "Updated successfully",
            error: false,
            success: true,
            data: updatedUser
        });

    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

// ── Forgot Password ──
export async function forgotPasswordController(request, response) {
    try {
        const { email } = request.body;

        if (!email) {
            return response.status(400).json({
                message: "Provide email address",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findOne({ email });

        if (!user) {
            return response.status(400).json({
                message: "Email not available",
                error: true,
                success: false
            });
        }

        const otp = generatedOtp();
        const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now

        await UserModel.findByIdAndUpdate(user._id, {
            forgot_password_otp: otp,
            forgot_password_expiry: expiry,
            forgot_password_verified: false
        });

        await sendEmail({
            sendTo: email,
            subject: "Reset your Hanuman Tiles password",
            html: forgotPasswordTemplate({
                name: user.name,
                otp: otp
            })
        });

        return response.json({
            message: "OTP sent to your email. Check your inbox.",
            error: false,
            success: true
        });

    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

//verify forgot password otp
export async function verifyForgotPasswordOtp(request,response){
    try {
        const { email , otp }  = request.body

        if(!email || !otp){
            return response.status(400).json({
                message : "Provide required field email, otp.",
                error : true,
                success : false
            })
        }

        const user = await UserModel.findOne({ email })

        if(!user){
            return response.status(400).json({
                message : "Email not available",
                error : true,
                success : false
            })
        }

        const currentTime = new Date()

        if(!user.forgot_password_expiry || user.forgot_password_expiry < currentTime  ){
            return response.status(400).json({
                message : "Otp is expired",
                error : true,
                success : false
            })
        }

        if(otp !== user.forgot_password_otp){
            return response.status(400).json({
                message : "Invalid otp",
                error : true,
                success : false
            })
        }

        //if otp is not expired
        //otp === user.forgot_password_otp

        const updateUser = await UserModel.findByIdAndUpdate(user?._id,{
            forgot_password_otp : "",
            forgot_password_expiry : null,
            forgot_password_verified: true
        })
        
        return response.json({
            message : "Verify otp successfully",
            error : false,
            success : true
        })

    } catch (error) {
        return response.status(500).json({
            message : error.message || error,
            error : true,
            success : false
        })
    }
}

//reset the password
export async function resetpassword(request,response){
    try {
        const { email , newPassword, confirmPassword } = request.body 

        if(!email || !newPassword || !confirmPassword){
            return response.status(400).json({
                message : "provide required fields email, newPassword, confirmPassword",
                error : true,
                success : false
            })
        }

        const user = await UserModel.findOne({ email })

        if(!user){
            return response.status(400).json({
                message : "Email is not available",
                error : true,
                success : false
            })
        }

        if(newPassword !== confirmPassword){
            return response.status(400).json({
                message : "newPassword and confirmPassword must be same.",
                error : true,
                success : false,
            })
        }

        if(!user.forgot_password_verified){
            return response.status(400).json({
                message : "Please verify OTP before resetting password.",
                error : true,
                success : false,
            })
        }

        const salt = await bcryptjs.genSalt(10)
        const hashPassword = await bcryptjs.hash(newPassword,salt)

        const update = await UserModel.findByIdAndUpdate(user._id,{
            password : hashPassword,
            forgot_password_verified: false,
            forgot_password_otp: "",
            forgot_password_expiry: null
        })

        return response.json({
            message : "Password updated successfully.",
            error : false,
            success : true
        })

    } catch (error) {
        return response.status(500).json({
            message : error.message || error,
            error : true,
            success : false
        })
    }
}


// ── Refresh Token ──
export async function refreshToken(request, response) {
    try {
        const token = request.cookies.refreshToken || request?.headers?.authorization?.split(" ")[1];

        if (!token) {
            return response.status(401).json({
                message: "No refresh token provided",
                error: true,
                success: false
            });
        }

        const decoded = jwt.verify(token, REFRESH_TOKEN_SECRET);

        if (!decoded?._id) {
            return response.status(401).json({
                message: "Invalid token payload",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(decoded._id).select("role status refresh_token");

        if (!user || user.status !== "Active" || user.refresh_token !== token) {
            return response.status(401).json({
                message: "Token is invalid or expired",
                error: true,
                success: false
            });
        }

        const newAccessToken = generatedAccessToken(user._id, user.role);

        response.cookie('accessToken', newAccessToken, getCookieOptions());

        return response.json({
            message: "New access token generated",
            error: false,
            success: true,
            data: {
                accessToken: newAccessToken
            }
        });

    } catch (error) {
        const message = error.name === "JsonWebTokenError" || error.name === "TokenExpiredError"
            ? "Token is invalid or expired"
            : error.message || error;

        return response.status(401).json({
            message,
            error: true,
            success: false
        });
    }
}

// ── Get Logged-in User Details ──
export async function userDetails(request, response) {
    try {
        const userId = getUserId(request);
        if (!userId) {
            return response.status(401).json({
                message: "Not authenticated",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(userId).select('-password -refresh_token');

        return response.json({
            message: 'User details',
            data: user,
            error: false,
            success: true
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || "Something went wrong",
            error: true,
            success: false
        });
    }
}

export async function getPendingAdminRequestsController(request, response) {
    try {
        if (mongoose.connection.readyState !== 1) {
            return response.status(503).json({
                message: "Database is not connected. Please check MongoDB connection.",
                error: true,
                success: false
            })
        }

        const pendingUsers = await UserModel.find({ role: { $in: ["pending", "PENDING"] } })
            .select("name email role createdAt")
            .sort({ createdAt: -1 });

        return response.json({
            message: "Pending admin requests",
            error: false,
            success: true,
            data: pendingUsers
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

export async function approveAdminRequestController(request, response) {
    try {
        if (mongoose.connection.readyState !== 1) {
            return response.status(503).json({
                message: "Database is not connected. Please check MongoDB connection.",
                error: true,
                success: false
            })
        }

        const { id } = request.params;
        const user = await UserModel.findById(id);

        if (!user) {
            return response.status(404).json({
                message: "User not found",
                error: true,
                success: false
            });
        }

        user.role = "admin";
        await user.save();

        return response.json({
            message: "User is now Admin",
            error: false,
            success: true
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}

export async function rejectAdminRequestController(request, response) {
    try {
        if (mongoose.connection.readyState !== 1) {
            return response.status(503).json({
                message: "Database is not connected. Please check MongoDB connection.",
                error: true,
                success: false
            })
        }

        const { id } = request.params;
        const user = await UserModel.findById(id);

        if (!user) {
            return response.status(404).json({
                message: "User not found",
                error: true,
                success: false
            });
        }

        if (normalizeRole(user.role) !== "pending") {
            return response.status(400).json({
                message: "This user has no pending admin request",
                error: true,
                success: false
            });
        }

        user.role = "user";
        await user.save();

        return response.json({
            message: "Admin request rejected",
            error: false,
            success: true
        });
    } catch (error) {
        return response.status(500).json({
            message: error.message || error,
            error: true,
            success: false
        });
    }
}
