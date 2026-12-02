// Reads ?page=&limit= from the query string with safe bounds.
export function getPagination(query, defaultLimit = 20) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function paginated(items, total, page, limit) {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

// Escapes user text so it can be used safely inside a RegExp search.
export function escapeRegex(text) {
  return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Reads ?sort=field&order=asc|desc, allowing only known fields.
export function getSort(query, allowedFields, defaultField = "createdAt") {
  const field = allowedFields.includes(query.sort) ? query.sort : defaultField;
  const direction = query.order === "asc" ? 1 : -1;
  return { [field]: direction };
}
