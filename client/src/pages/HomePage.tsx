import { useCallback, useEffect, useRef, useState } from 'react';
import { MESSAGES, type CategoryDto, type ProductDto } from '@shop/shared';
import { getCategories, getProducts } from '../api/catalog';
import { ApiError } from '../api/http';
import { Banner } from '../components/Banner';
import { CategoryBar } from '../components/CategoryBar';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProductGrid } from '../components/ProductGrid';
import { Toast } from '../components/Toast';
import { useCart } from '../state/CartContext';
import styles from '../styles/Product.module.css';

export function HomePage() {
  const { addOne, inFlight, error: cartError, clearError } = useCart();
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [products, setProducts] = useState<ProductDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(async (slug: string | undefined) => {
    const seq = ++requestSeq.current;
    setError(null);
    try {
      const [cats, list] = await Promise.all([getCategories(), getProducts(slug)]);
      if (seq !== requestSeq.current) return; // a newer category was chosen
      setCategories(cats);
      setProducts(list);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(e instanceof ApiError ? e.message : MESSAGES.GENERIC_ERROR);
    }
  }, []);

  // Category change reloads data without a page reload (FR-016).
  useEffect(() => {
    void load(selected);
  }, [load, selected]);

  const onAdd = async (productId: number) => {
    const ok = await addOne(productId);
    if (ok) setToast(MESSAGES.ADDED_TO_CART);
  };

  const message = toast ?? cartError;
  return (
    <main className={styles.home}>
      <Banner />
      <CategoryBar categories={categories} selected={selected} onSelect={setSelected} />
      <Toast
        message={message}
        onDismiss={() => {
          setToast(null);
          clearError();
        }}
      />
      {error ? <ErrorBanner message={error} onRetry={() => void load(selected)} /> : null}
      {!error && products === null ? <p role="status">Loading products…</p> : null}
      {products !== null && products.length === 0 && !error ? (
        <p className={styles.empty}>{MESSAGES.EMPTY_CATEGORY}</p>
      ) : null}
      {products !== null && products.length > 0 ? (
        <ProductGrid products={products} inFlight={inFlight} onAdd={onAdd} />
      ) : null}
    </main>
  );
}
