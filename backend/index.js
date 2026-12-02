import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
dotenv.config()
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import helmet from 'helmet'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import connectDB from './config/connectDB.js'
import userRouter from './routes/user.route.js'
import productRouter from './routes/product.route.js'
import mongoose from 'mongoose'
import erpRouter from './erp/routes.js'
import { ensureDefaultRoles } from './erp/seed/seedRoles.js'
import { ensureCatalogDefaults } from './erp/seed/seedCatalog.js'
import { ensureAccountingDefaults } from './erp/services/accountingService.js'
import { getSystemSettings } from './erp/services/settingsService.js'
import { startJobs } from './erp/services/jobsService.js'


const app = express()
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

app.set('trust proxy', 1)

// FRONTEND_URL may hold several sites, comma separated
// (e.g. "https://hanuman-tiles.vercel.app,https://www.hanumantiles.com").
const allowedOrigins = [
    ...(process.env.FRONTEND_URL || "").split(",").map((u) => u.trim().replace(/[/]+$/, "")).filter(Boolean),
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:3000",
];

// In production, allow the Render domain as well
if (process.env.RENDER_EXTERNAL_URL) {
    allowedOrigins.push(process.env.RENDER_EXTERNAL_URL);
}

app.use(
    cors({
        credentials: true,
        origin: function (origin, callback) {
            // Allow requests with no origin (server-to-server, mobile apps, curl, etc.)
            if (!origin || allowedOrigins.includes(origin)) {
                callback(null, true);
            } else {
                // In production, be strict; in dev, be permissive
                if (process.env.NODE_ENV === 'production') {
                    console.warn("Blocked by CORS:", origin);
                    callback(new Error("Not allowed by CORS"));
                } else {
                    callback(null, true);
                }
            }
        },
    })
)
app.use(express.json());
app.use(cookieParser());
app.use(morgan("combined"))
app.use(helmet({
    crossOriginResourcePolicy : false
}))

const PORT = process.env.PORT || 8080

app.get("/api/health",(request,response)=>{
    response.json({
        message : "Server is running " + PORT
    })
})

app.use('/api/user',userRouter)
app.use('/api/products', productRouter)
app.use('/api/erp', erpRouter)

// Serve uploaded files (avatars, etc.)
const uploadsPath = path.join(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsPath));

// Website product photos (frontend/public/images). In production they are inside frontend/dist;
// in development this lets the admin panel show them too.
if (process.env.NODE_ENV !== 'production') {
    app.use('/images', express.static(path.join(__dirname, '..', 'frontend', 'public', 'images')))
}

const frontendDistPath = path.join(__dirname, '..', 'frontend', 'dist')
const adminDistPath = path.join(__dirname, '..', 'admin', 'dist')

// When the website and ERP are hosted separately (Vercel), the dist folders are not here
// and this server is API-only.
const hasBuiltSites = fs.existsSync(path.join(frontendDistPath, 'index.html'))

if (process.env.NODE_ENV === 'production' && hasBuiltSites) {
    // ERP admin panel is served at /erp (built from the admin/ folder)
    app.use('/erp', express.static(adminDistPath))
    app.get(/^\/erp(\/.*)?$/, (request, response) => {
        response.sendFile(path.join(adminDistPath, 'index.html'))
    })

    app.use(express.static(frontendDistPath))

    app.get(/.*/, (request, response) => {
        response.sendFile(path.join(frontendDistPath, 'index.html'))
    })
} else {
    app.get("/",(request,response)=>{
        response.json({
            message : "Server is running " + PORT
        })
    })
}

app.listen(PORT, () => {
    console.log("Server is running", PORT)
})

// Create the default ERP roles once MongoDB is connected (safe to run every start).
// Roles first: the default approval rules refer to them.
mongoose.connection.on('connected', async () => {
    await ensureDefaultRoles()
    await ensureCatalogDefaults()
    await ensureAccountingDefaults()
    await getSystemSettings()
    // Hourly reminders + daily automatic backup (Phase 10)
    startJobs()
})


connectDB();
