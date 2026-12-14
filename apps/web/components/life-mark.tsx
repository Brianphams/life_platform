export function LifeMark() {
  return (
    <span className="hmb-logo-plate">
      <img
        className="hmb-logo-light"
        src="/images/hmb-life-logo.png"
        width={480}
        height={160}
        decoding="async"
        fetchPriority="high"
        alt="HMB Life"
      />
      <img
        className="hmb-logo-dark"
        src="/images/hmb-life-logo-dark.png"
        width={480}
        height={160}
        decoding="async"
        loading="lazy"
        alt="HMB Life"
      />
    </span>
  );
}
