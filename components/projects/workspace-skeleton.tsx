export function WorkspaceSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden>
      <div className="h-4 w-32 rounded bg-surface-raised" />
      <div className="h-9 w-2/3 max-w-md rounded bg-surface-raised" />
      <div className="flex gap-2">
        <div className="h-6 w-24 rounded bg-surface-raised" />
        <div className="h-6 w-28 rounded bg-surface-raised" />
        <div className="h-6 w-24 rounded bg-surface-raised" />
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="h-56 rounded-md border border-line bg-surface" />
          <div className="h-72 rounded-md border border-line bg-surface" />
        </div>
        <div className="space-y-5 lg:col-span-4">
          <div className="h-36 rounded-md border border-line bg-surface" />
          <div className="h-96 rounded-md border border-line bg-surface" />
        </div>
      </div>
    </div>
  );
}
