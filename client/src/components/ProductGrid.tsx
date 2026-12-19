import type { ProductDto } from '@shop/shared';
import { ProductCard } from './ProductCard';
import styles from '../styles/Product.module.css';

interface Props {
  products: ProductDto[];
  inFlight: ReadonlySet<number>;
  onAdd(productId: number): void;
}

export function ProductGrid({ products, inFlight, onAdd }: Props) {
  return (
    <ul className={styles.grid} aria-label="Products">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} busy={inFlight.has(p.id)} onAdd={onAdd} />
      ))}
    </ul>
  );
}
