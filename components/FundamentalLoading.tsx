export function FundamentalCardSkeleton({ label }: { label?: string }) {
  return (
    <article className="panel fundamental-card fundamental-card-loading" aria-busy="true" aria-label={label}>
      {label ? <h3>{label}</h3> : <span className="fundamental-loading-title" aria-hidden="true" />}
      <span className="fundamental-loading-value" aria-hidden="true" />
      <div className="fundamental-loading-plot" aria-hidden="true" />
      <span className="fundamental-loading-ranges" aria-hidden="true" />
    </article>
  );
}

export function FundamentalLoading() {
  return (
    <div className="fundamental-grid" aria-label="Loading fundamental charts" aria-busy="true">
      {Array.from({ length: 9 }, (_, index) => <FundamentalCardSkeleton key={index} />)}
    </div>
  );
}
