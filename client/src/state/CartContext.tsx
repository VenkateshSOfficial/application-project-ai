import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CartDto } from '@shop/shared';
import { MESSAGES } from '@shop/shared';
import * as cartApi from '../api/cart';
import { ApiError } from '../api/http';
import { useAuth } from './AuthContext';

const EMPTY_CART: CartDto = { items: [], totalQuantity: 0, totalAmountMinor: 0 };

interface CartValue {
  cart: CartDto;
  loaded: boolean;
  /** Product ids that have a request in flight. Their controls must be disabled. */
  inFlight: ReadonlySet<number>;
  error: string | null;
  clearError(): void;
  refresh(): Promise<void>;
  addOne(productId: number): Promise<boolean>;
  setQuantity(productId: number, quantity: number): Promise<boolean>;
  remove(productId: number): Promise<boolean>;
}

const CartContext = createContext<CartValue | null>(null);

/**
 * Cart state with race protection (DR-005, DD-011, AC-029):
 * - at most one mutation in flight per product (extra clicks are ignored);
 * - every request gets a global sequence number at send time and only a response with a higher
 *   number than the last applied one is shown;
 * - when a response is discarded, one GET /api/cart reconciles the state.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [cart, setCart] = useState<CartDto>(EMPTY_CART);
  const [loaded, setLoaded] = useState(false);
  const [inFlight, setInFlight] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef(new Set<number>());
  const pendingRef = useRef(0);
  const seqRef = useRef(0);
  const appliedRef = useRef(0);
  const needsReconcile = useRef(false);

  const syncInFlight = () => setInFlight(new Set(inFlightRef.current));

  const apply = useCallback((seq: number, next: CartDto): boolean => {
    if (seq > appliedRef.current) {
      appliedRef.current = seq;
      setCart(next);
      setLoaded(true);
      return true;
    }
    needsReconcile.current = true; // stale response discarded
    return false;
  }, []);

  const refreshInternal = useCallback(
    async (keepError: boolean) => {
      const seq = ++seqRef.current;
      pendingRef.current += 1;
      try {
        apply(seq, await cartApi.getCart());
        if (!keepError) setError(null);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : MESSAGES.GENERIC_ERROR);
      } finally {
        pendingRef.current -= 1;
      }
    },
    [apply],
  );

  const refresh = useCallback(() => refreshInternal(false), [refreshInternal]);

  const reconcileIfNeeded = useCallback(async () => {
    if (needsReconcile.current && pendingRef.current === 0) {
      needsReconcile.current = false;
      await refreshInternal(true); // keeps the message of the failed change visible
    }
  }, [refreshInternal]);

  const mutate = useCallback(
    async (productId: number, call: () => Promise<CartDto>): Promise<boolean> => {
      if (inFlightRef.current.has(productId)) return false;
      inFlightRef.current.add(productId);
      syncInFlight();
      const seq = ++seqRef.current;
      pendingRef.current += 1;
      let ok = false;
      try {
        ok = apply(seq, await call());
        setError(null);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : MESSAGES.GENERIC_ERROR);
        needsReconcile.current = true; // show the server's truth after a failed change
      } finally {
        pendingRef.current -= 1;
        inFlightRef.current.delete(productId);
        syncInFlight();
      }
      await reconcileIfNeeded();
      return ok;
    },
    [apply, reconcileIfNeeded],
  );

  useEffect(() => {
    if (status === 'authenticated') {
      void refresh();
    } else if (status === 'anonymous') {
      appliedRef.current = seqRef.current;
      setCart(EMPTY_CART);
      setLoaded(false);
      setError(null);
    }
  }, [status, refresh]);

  const value = useMemo<CartValue>(
    () => ({
      cart,
      loaded,
      inFlight,
      error,
      clearError: () => setError(null),
      refresh,
      addOne: (id) => mutate(id, () => cartApi.addToCart(id)),
      setQuantity: (id, q) => mutate(id, () => cartApi.setCartQuantity(id, q)),
      remove: (id) => mutate(id, () => cartApi.removeFromCart(id)),
    }),
    [cart, loaded, inFlight, error, refresh, mutate],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const v = useContext(CartContext);
  if (!v) throw new Error('useCart must be used inside CartProvider');
  return v;
}
