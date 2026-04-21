import { CsvImportClient } from "./csv-import-client";

export default async function CsvImportPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <CsvImportClient organizationId={organizationId} />;
}
