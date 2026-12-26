import { ServiceError } from "@/lib/garments/errors";
import { json, readUpload, withUser } from "@/lib/garments/http";
import { createGarment, isUuid, listGarments } from "@/lib/garments/service";

export async function GET() {
  return withUser(async (context) => json({ garments: await listGarments(context) }));
}

export async function POST(request: Request) {
  return withUser(async (context) => {
    const { form, file } = await readUpload(request);
    const uploadId = form.get("client_upload_id");
    if (!isUuid(uploadId)) throw new ServiceError("invalid_input", "client_upload_id must be a UUID.");
    const { garment, created } = await createGarment(context, uploadId, file);
    return json({ garment }, created ? 201 : 200);
  });
}
