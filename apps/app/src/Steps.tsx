import styles from "./steps.module.css";

type StepsProps = Readonly<{
  names: readonly string[];
  /** The number of finished steps. */
  done: number;
}>;

/** How far a payment is. The text next to it says the same in words. */
export function Steps({ names, done }: StepsProps) {
  return (
    <ol className={styles.steps} aria-label="Progress">
      {names.map((name, i) => (
        <li
          key={name}
          className={i < done ? styles.done : undefined}
          aria-current={i === done ? "step" : undefined}
        >
          {name}
        </li>
      ))}
    </ol>
  );
}
