import { Link } from 'react-router';
import { MESSAGES } from '@shop/shared';
import { CartLine } from '../components/CartLine';
import { ErrorBanner } from '../components/ErrorBanner';
import { formatInr } from '../lib/formatInr';
import { useCart } from '../state/CartContext';
import styles from '../styles/Cart.module.css';

/** Shows the cart only. There is deliberately no checkout, buy or payment control (FR-033). */
export function CartPage() {
  const { cart, loaded, inFlight, error, refresh, setQuantity, remove } = useCart();

  return (
    <main className={styles.page}>
      <h1>Your Cart</h1>
      {error ? <ErrorBanner message={error} onRetry={() => void refresh()} /> : null}
      {!loaded && !error ? <p role="status">Loading cart…</p> : null}
      {loaded && cart.items.length === 0 ? (
        <section className={styles.empty}>
          <p>{MESSAGES.EMPTY_CART}</p>
          <Link to="/">Continue Shopping</Link>
        </section>
      ) : null}
      {cart.items.length > 0 ? (
        <>
          <ul className={styles.lines} aria-label="Cart items">
            {cart.items.map((item) => (
              <CartLine
                key={item.productId}
                item={item}
                busy={inFlight.has(item.productId)}
                onSetQuantity={(id, q) => void setQuantity(id, q)}
                onRemove={(id) => void remove(id)}
              />
            ))}
          </ul>
          <section className={styles.summary} aria-label="Cart summary">
            <p>
              Total items: <strong data-testid="total-items">{cart.totalQuantity}</strong>
            </p>
            <p>
              Total amount: <strong data-testid="total-amount">{formatInr(cart.totalAmountMinor)}</strong>
            </p>
            <Link to="/">Continue Shopping</Link>
          </section>
        </>
      ) : null}
    </main>
  );
}
