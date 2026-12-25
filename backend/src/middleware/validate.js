/**
 * middleware/validate.js
 * Zod-based request body and query validator middleware factory.
 * Usage: router.post('/path', validate({ body: MySchema }), handler)
 */
import { z } from "zod";

/**
 * @param {{ body?: z.ZodTypeAny, query?: z.ZodTypeAny, params?: z.ZodTypeAny }} schemas
 */
export function validate(schemas) {
  return (req, res, next) => {
    const errors = {};

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        errors.body = result.error.flatten().fieldErrors;
      } else {
        req.body = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        errors.query = result.error.flatten().fieldErrors;
      } else {
        req.query = result.data;
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        errors.params = result.error.flatten().fieldErrors;
      } else {
        req.params = result.data;
      }
    }

    if (Object.keys(errors).length > 0) {
      return res.status(422).json({
        error: "Validation failed",
        details: errors,
      });
    }

    next();
  };
}

// ── Common Zod schemas ────────────────────────────────────────────────────────
export const Uuid = z.string().uuid();

export const PaginationQuery = z.object({
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(200).default(50),
  status:   z.string().optional(),
  category: z.string().optional(),
  priority: z.string().optional(),
  search:   z.string().optional(),
});

// Earlier SQLite projects have GUIDs without RFC UUID version and variant bits.
export const ProjectId = z.guid();

export const ProjectParams = z.object({
  pid: ProjectId,
});

export const ItemParams = z.object({
  pid: ProjectId,
  id:  Uuid,
});
