import mongoose from "mongoose";

// An error with an HTTP status code. Throw it from a controller and
// asyncHandler turns it into a JSON response.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Wraps an async controller so we don't need try/catch in every one.
export function asyncHandler(fn) {
  return async (request, response, next) => {
    try {
      await fn(request, response, next);
    } catch (error) {
      next(error);
    }
  };
}

// Stops the request early with 503 if MongoDB isn't connected.
export function requireDatabase(request, response, next) {
  if (mongoose.connection.readyState !== 1) {
    return response.status(503).json({
      message: "Database is not connected. Please check MongoDB connection.",
      error: true,
      success: false
    });
  }
  next();
}

// Final error handler for the ERP router.
// eslint-disable-next-line no-unused-vars
export function erpErrorHandler(error, request, response, next) {
  let status = error.status || 500;
  let message = error.message || "Something went wrong";

  // Mongoose validation error -> 400 with the first message
  if (error.name === "ValidationError") {
    status = 400;
    message = Object.values(error.errors)[0]?.message || "Invalid data";
  }

  // Invalid ObjectId in a URL -> 400
  if (error.name === "CastError") {
    status = 400;
    message = `Invalid ${error.path}`;
  }

  // Two people saved the same record at the same moment -> 409
  if (error.name === "VersionError") {
    status = 409;
    message = "Someone else just updated this record. Refresh and try again.";
  }

  // Upload problems (file too big, wrong type) -> 400
  if (error.name === "MulterError") {
    status = 400;
    message = error.code === "LIMIT_FILE_SIZE" ? "The file is too large" : error.message;
  }
  if (/^Only image files|^This file type is not allowed/.test(error.message || "")) status = 400;

  // Duplicate unique key -> 409
  if (error.code === 11000) {
    status = 409;
    const field = Object.keys(error.keyValue || {})[0] || "value";
    message = `This ${field} is already in use`;
  }

  if (status >= 500) console.error("ERP error:", error);

  response.status(status).json({
    message,
    details: error.details,
    error: true,
    success: false
  });
}

export function ok(response, data, message = "OK", status = 200) {
  return response.status(status).json({ message, data, error: false, success: true });
}
