import { json, readUpload, withUser } from "@/lib/garments/http";
import { removeView, saveView } from "@/lib/garments/service";

type Props = { params: Promise<{ id: string; side: string }> };

export async function PUT(request: Request, { params }: Props) {
  const { id, side } = await params;
  return withUser(async (context) => {
    const { file } = await readUpload(request);
    return json({ garment: await saveView(context, id, side, file) });
  });
}

export async function DELETE(_request: Request, { params }: Props) {
  const { id, side } = await params;
  return withUser(async (context) => json({ garment: await removeView(context, id, side) }));
}
