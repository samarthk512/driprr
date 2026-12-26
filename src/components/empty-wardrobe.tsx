import { LinkButton } from "./button";
import { HangerRail } from "./hanger-rail";
import { PlusIcon } from "./icons";
import { QueueStrip } from "./queue-strip";

export function EmptyWardrobe({ children }: { children: string }) {
  return (
    <div className="pb-28 sm:pb-16">
      <div className="-mx-4 overflow-hidden text-control sm:-mx-6 lg:-mx-10">
        <HangerRail className="mt-6 max-h-64 lg:mt-10" />
      </div>
      <div className="mx-auto mt-6 max-w-md sm:mt-12">
        <h1 className="type-wide text-[2rem]">Hang something up</h1>
        <p className="mt-3 text-muted">{children}</p>
        <LinkButton href="/wardrobe/add" className="mt-7 w-full sm:w-auto">
          <PlusIcon />
          Add photos
        </LinkButton>
      </div>
      <div className="mx-auto mt-6 max-w-md empty:hidden">
        <QueueStrip />
      </div>
    </div>
  );
}
