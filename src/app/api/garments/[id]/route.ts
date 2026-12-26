import { garmentPatchSchema } from "@/lib/domain/garment";
import { ServiceError } from "@/lib/garments/errors";
import { json, noContent, readJson, withUser } from "@/lib/garments/http";
import { deleteGarment, getGarment, patchGarment } from "@/lib/garments/service";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (context) => json({ garment: await getGarment(context, id) }));
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (context) => {
    const patch = garmentPatchSchema.safeParse(await readJson(request));
    if (!patch.success) {
      const field = patch.error.issues[0]?.path[0];
      throw new ServiceError("invalid_input", field ? `Please check this field: ${String(field)}.` : "The changes were not valid.");
    }
    if (Object.keys(patch.data).length === 0) throw new ServiceError("invalid_input", "There was nothing to change.");
    return json({ garment: await patchGarment(context, id, patch.data) });
  });
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (context) => {
    await deleteGarment(context, id);
    return noContent();
  });
}
