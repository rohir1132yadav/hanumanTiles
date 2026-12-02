import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";

// ── POST /api/erp/uploads/product-image ── (multipart field name: "image")
// The file is saved by multer before this runs (see routes.js).
export async function uploadProductImage(request, response) {
  if (!request.file) throw new HttpError(400, "Choose an image to upload");

  const url = `/uploads/products/${request.file.filename}`;

  await logAudit(request, {
    action: "upload.product_image", module: "products",
    description: `Uploaded product image ${request.file.originalname}`,
    after: { url, size: request.file.size },
  });

  return ok(response, { url }, "Image uploaded", 201);
}
