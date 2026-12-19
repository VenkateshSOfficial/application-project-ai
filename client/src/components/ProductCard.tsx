import { useRef, useState } from 'react';
import { MESSAGES, PLACEHOLDER_IMAGE_PATH, type ProductDto } from '@shop/shared';
import { formatInr } from '../lib/formatInr';
import styles from '../styles/Product.module.css';

interface Props {
  product: ProductDto;
  busy: boolean;
  onAdd(productId: number): void;
}

export function ProductCard({ product, busy, onAdd }: Props) {
  const [failed, setFailed] = useState(false);
  const fellBack = useRef(false);
  const missing = product.imageUrl === null || failed;
  const src = missing ? PLACEHOLDER_IMAGE_PATH : product.imageUrl!;
  const alt = missing ? `${product.name} (image ${MESSAGES.NOT_FOUND})` : product.imageAlt;

  // Fall back once only: a failing placeholder must not loop onError (DR-019).
  const onError = () => {
    if (fellBack.current) return;
    fellBack.current = true;
    setFailed(true);
  };

  return (
    <li className={styles.card}>
      <img src={src} alt={alt} className={styles.image} loading="lazy" onError={onError} />
      <h3 className={styles.name}>{product.name}</h3>
      <p className={styles.rating}>
        Rating: <span>{product.rating === null ? MESSAGES.RATING_NOT_FOUND : product.rating.toFixed(1)}</span>
      </p>
      <p className={styles.price}>{formatInr(product.priceMinor)}</p>
      <button type="button" className={styles.add} disabled={busy} onClick={() => onAdd(product.id)}>
        Add to Cart
      </button>
    </li>
  );
}
