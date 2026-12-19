import { MAX_LINE_QUANTITY, MESSAGES, PLACEHOLDER_IMAGE_PATH, type CartItemDto } from '@shop/shared';
import { useRef, useState } from 'react';
import { formatInr } from '../lib/formatInr';
import styles from '../styles/Cart.module.css';

interface Props {
  item: CartItemDto;
  busy: boolean;
  onSetQuantity(productId: number, quantity: number): void;
  onRemove(productId: number): void;
}

export function CartLine({ item, busy, onSetQuantity, onRemove }: Props) {
  const [failed, setFailed] = useState(false);
  const fellBack = useRef(false);
  const missing = item.imageUrl === null || failed;
  return (
    <li className={styles.line}>
      <img
        src={missing ? PLACEHOLDER_IMAGE_PATH : item.imageUrl!}
        alt={missing ? `${item.name} (image ${MESSAGES.NOT_FOUND})` : item.imageAlt}
        className={styles.thumb}
        onError={() => {
          if (fellBack.current) return;
          fellBack.current = true;
          setFailed(true);
        }}
      />
      <div className={styles.info}>
        <h3>{item.name}</h3>
        <p>Price: {formatInr(item.unitPriceMinor)}</p>
      </div>
      <div className={styles.qty} role="group" aria-label={`Quantity for ${item.name}`}>
        <button
          type="button"
          aria-label={`Decrease quantity of ${item.name}`}
          disabled={busy || item.quantity <= 1}
          onClick={() => onSetQuantity(item.productId, item.quantity - 1)}
        >
          −
        </button>
        <span aria-live="polite" data-testid={`qty-${item.productId}`}>
          {item.quantity}
        </span>
        <button
          type="button"
          aria-label={`Increase quantity of ${item.name}`}
          disabled={busy || item.quantity >= MAX_LINE_QUANTITY}
          onClick={() => onSetQuantity(item.productId, item.quantity + 1)}
        >
          +
        </button>
      </div>
      <p className={styles.lineTotal}>{formatInr(item.lineTotalMinor)}</p>
      <button
        type="button"
        className={styles.remove}
        disabled={busy}
        onClick={() => onRemove(item.productId)}
      >
        Remove
      </button>
    </li>
  );
}
