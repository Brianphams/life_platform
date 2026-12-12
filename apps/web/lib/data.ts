import { cache } from "react";
import type { Company, Job, Page } from "@talentflow/contracts";

export class PublicApiError extends Error {
  constructor(public status: number) {
    super("Không thể tải dữ liệu tuyển dụng.");
  }
}

async function get<T>(path: string): Promise<T> {
  const origin = process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001";
  try {
    const response = await fetch(new URL(`/api/public/v1/${path}`, origin), {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new PublicApiError(response.status);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof PublicApiError) throw error;
    throw new PublicApiError(503);
  }
}

export const jobs = (params: URLSearchParams) =>
  get<Page<Job>>(`jobs?${params}`);

export const companies = (page: number) =>
  get<Page<Company>>(`companies?page=${page}&limit=100`);

export const job = cache(async (id: string): Promise<Job | null> => {
  try {
    return await get<Job>(`jobs/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 404) return null;
    throw error;
  }
});

export const company = cache(async (id: string): Promise<Company | null> => {
  try {
    return await get<Company>(`companies/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 404) return null;
    throw error;
  }
});
