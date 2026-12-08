import WorkspaceClient from "./WorkspaceClient";

type WorkspaceSearchParams = {
  journey_id?: string | string[];
};

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<WorkspaceSearchParams>;
}) {
  const params = await searchParams;
  const journeyParam = params.journey_id;
  const initialJourneyId = Array.isArray(journeyParam)
    ? journeyParam[0] ?? null
    : journeyParam ?? null;

  return <WorkspaceClient initialJourneyId={initialJourneyId} />;
}
