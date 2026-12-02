/**
 * Case-insensitive "contains" filter for Prisma text searches.
 * PostgreSQL compares text case-sensitively, so admin searches use this (ILIKE) to match
 * "shirt" with "Shirt".
 */
export const like = (q: string) => ({ contains: q, mode: "insensitive" as const });
