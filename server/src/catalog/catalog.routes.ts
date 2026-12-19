import { Router, type RequestHandler } from 'express';
import { categoryQuerySchema, type CategoryQuery } from '@shop/shared';
import type { CatalogRepositoryLike } from '../db/repositories/catalog.repo.js';
import { validate } from '../middleware/validate.js';

export function catalogRoutes(repo: CatalogRepositoryLike, requireAuth: RequestHandler): Router {
  const router = Router();

  router.get('/categories', requireAuth, async (_req, res, next) => {
    try {
      res.json(await repo.listCategories());
    } catch (err) {
      next(err);
    }
  });

  // Unknown or empty category gives 200 [] (FR-020).
  router.get('/products', requireAuth, validate({ query: categoryQuerySchema }), async (req, res, next) => {
    try {
      const { category } = req.valid!.query as CategoryQuery;
      res.json(await repo.listProducts(category));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
