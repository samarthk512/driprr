import { after } from "next/server";
import { json, withUser } from "@/lib/garments/http";
import { getModelMaker, modelLimit } from "@/lib/models";
import { finishModel, getModel, startModel } from "@/lib/models/service";

/** Making a model takes a minute or so. The answer goes out at once and the rest happens after it. */
export const maxDuration = 300;
const WAIT = { forMs: 270_000, everyMs: 5_000 };

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (context) => json({ model: await getModel(context, id, getModelMaker()) }));
}

export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (context) => {
    const maker = getModelMaker();
    const model = await startModel(context, id, maker, modelLimit());
    if (maker && model.state === "making") after(() => finishModel(context, id, maker, WAIT));
    return json({ model });
  });
}
