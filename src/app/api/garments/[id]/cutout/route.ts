import { json, readUpload, withUser } from "@/lib/garments/http";
import { saveCutout } from "@/lib/garments/service";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(async (context) => {
    const { file } = await readUpload(request);
    return json({ garment: await saveCutout(context, id, file) });
  });
}
