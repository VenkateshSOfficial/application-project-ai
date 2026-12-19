import styles from '../styles/Feedback.module.css';

interface Props {
  message: string | null;
  onDismiss(): void;
}

/** Polite live region. Renders nothing visible when there is no message, but the region stays mounted. */
export function Toast({ message, onDismiss }: Props) {
  return (
    <div role="status" aria-live="polite" className={message ? styles.toast : styles.toastHidden}>
      {message ? (
        <>
          <span>{message}</span>
          <button type="button" className={styles.link} onClick={onDismiss} aria-label="Dismiss message">
            ×
          </button>
        </>
      ) : null}
    </div>
  );
}
