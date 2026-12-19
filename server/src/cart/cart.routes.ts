import { Router, type RequestHandler } from 'express';
import {
  addToCartSchema,
  productIdParam,
  updateQuantitySchema,
  type AddToCartInput,
  type ProductIdParam,
  type UpdateQuantityInput,
} from '@shop/shared';
import type { CartService } from './cart.service.js';
import { validate } from '../middleware/validate.js';

/** No route takes a user id: it always comes from the session (AC-034). */
export function cartRoutes(service: CartService, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      res.json(await service.get(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/items', validate({ body: addToCartSchema }), async (req, res, next) => {
    try {
      const { productId } = req.valid!.body as AddToCartInput;
      res.json(await service.addOne(req.auth!.userId, productId));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/items/:productId',
    validate({ params: productIdParam, body: updateQuantitySchema }),
    async (req, res, next) => {
      try {
        const { productId } = req.valid!.params as ProductIdParam;
        const { quantity } = req.valid!.body as UpdateQuantityInput;
        res.json(await service.setQuantity(req.auth!.userId, productId, quantity));
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete('/items/:productId', validate({ params: productIdParam }), async (req, res, next) => {
    try {
      const { productId } = req.valid!.params as ProductIdParam;
      res.json(await service.remove(req.auth!.userId, productId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
