import type { CategoryDto } from '@shop/shared';
import styles from '../styles/Header.module.css';

interface Props {
  categories: CategoryDto[];
  /** Selected slug, or undefined for "All". */
  selected: string | undefined;
  onSelect(slug: string | undefined): void;
}

/** "All" plus the categories from the database (FR-015). Buttons are keyboard accessible. */
export function CategoryBar({ categories, selected, onSelect }: Props) {
  const item = (label: string, slug: string | undefined) => (
    <li key={slug ?? 'all'}>
      <button
        type="button"
        className={selected === slug ? `${styles.chip} ${styles.chipActive}` : styles.chip}
        aria-pressed={selected === slug}
        onClick={() => onSelect(slug)}
      >
        {label}
      </button>
    </li>
  );
  return (
    <nav aria-label="Categories" className={styles.categoryBar}>
      <ul>
        {item('All', undefined)}
        {categories.map((c) => item(c.name, c.slug))}
      </ul>
    </nav>
  );
}
