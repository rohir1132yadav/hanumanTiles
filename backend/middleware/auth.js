import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "hanuman-dev-secret";

export function auth(request, response, next) {
  const authHeader = request.headers.authorization || "";
  const headerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : authHeader;
  const token = headerToken || request.cookies?.accessToken;

  if (!token) {
    return response.status(401).json({ message: "No token", success: false, error: true });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    request.user = decoded;
    next();
  } catch (error) {
    return response.status(401).json({ message: "Invalid token", success: false, error: true });
  }
}

export function isAdmin(request, response, next) {
  const role = String(request?.user?.role || "").toLowerCase();

  if (role !== "admin") {
    return response.status(403).json({ message: "Admin only", success: false, error: true });
  }

  next();
}
