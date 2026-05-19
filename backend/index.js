import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
dotenv.config()
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import helmet from 'helmet'
import path from 'path'
import { fileURLToPath } from 'url'
import connectDB from './config/connectDB.js'
import userRouter from './routes/user.route.js'
import productRouter from './routes/product.route.js'


const app = express()
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

app.set('trust proxy', 1)

app.use(
    cors({
        credentials: true,
        origin: process.env.FRONTEND_URL || "http://localhost:5173",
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

const frontendDistPath = path.join(__dirname, '..', 'frontend', 'dist')

if (process.env.NODE_ENV === 'production') {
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

connectDB()
