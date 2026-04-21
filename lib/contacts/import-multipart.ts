import { ApiError } from "@/lib/api/errors";

export function assertCsvUpload(file: File) {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  const ok =
    name.endsWith(".csv") ||
    type === "text/csv" ||
    type === "application/csv" ||
    type === "text/plain";
  if (!ok) {
    throw ApiError.badRequest(
      "Upload a CSV file (.csv or text/csv, text/plain).",
    );
  }
}

export async function readCsvImportForm(request: Request): Promise<{
  csvText: string;
  mappingJson: unknown | undefined;
}> {
  const formData = await request.formData();
  const file = formData.get("file");
  if (!file || typeof file === "string") {
    throw ApiError.badRequest('Expected multipart field "file" with CSV data');
  }
  assertCsvUpload(file as File);
  const csvText = await (file as File).text();

  const mappingRaw = formData.get("mapping");
  let mappingJson: unknown | undefined;
  if (typeof mappingRaw === "string" && mappingRaw.trim()) {
    try {
      mappingJson = JSON.parse(mappingRaw) as unknown;
    } catch {
      throw ApiError.badRequest('Field "mapping" must be valid JSON when provided');
    }
  }

  return { csvText, mappingJson };
}
