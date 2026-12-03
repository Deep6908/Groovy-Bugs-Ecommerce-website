import React from 'react';
import { VinylLoading } from './GrooveBug';

export function SkeletonLine({ width = '100%', size = '' }) {
  return <div className={`gb-skeleton${size ? ` gb-skeleton-${size}` : ''}`} style={{ width }} aria-hidden="true" />;
}

export function CatalogSkeleton() {
  return <div className="gb-catalog-skeleton">
    <VinylLoading>Loading designs…</VinylLoading>
    <div className="gb-card-grid" aria-hidden="true">
      {[0, 1, 2, 3].map(index => <div key={index} className="gb-product-card">
        <div className="gb-product-image gb-skeleton-photo" />
        <div className="gb-card-content gb-skeleton-lines">
          <SkeletonLine width="42%" /><SkeletonLine width="85%" size="label" /><SkeletonLine width="58%" />
        </div>
      </div>)}
    </div>
  </div>;
}

export function ProductSkeleton() {
  return <div className="gb-product-layout gb-product-ready">
    <div className="gb-product-title gb-skeleton-lines gb-skeleton-product-title" aria-hidden="true">
      <SkeletonLine width="32%" /><SkeletonLine width="82%" size="title" />
    </div>
    <div className="gb-config-price gb-skeleton-lines" aria-hidden="true"><SkeletonLine width="52%" size="label" /><SkeletonLine width="42%" /></div>
    <div className="gb-gallery"><div className="gb-gallery-main gb-skeleton-photo"><VinylLoading>Loading product…</VinylLoading></div></div>
    <div className="gb-product-information gb-skeleton-lines" aria-hidden="true">
      <SkeletonLine width="42%" size="label" />
      <div className="gb-option-list">{[0, 1, 2, 3, 4].map(index => <SkeletonLine key={index} width="2.75rem" size="field" />)}</div>
      <SkeletonLine size="field" /><SkeletonLine size="field" /><SkeletonLine width="10rem" size="field" />
    </div>
  </div>;
}

export function FormSkeleton({ fields = 2, hasAction = true }) {
  return <div className="gb-skeleton-lines" aria-hidden="true">
    {Array.from({ length: fields }, (_, index) => <div className="gb-skeleton-field-group" key={index}>
      <SkeletonLine width={index % 2 ? '54%' : '34%'} /><SkeletonLine size="field" />
    </div>)}
    {hasAction && <SkeletonLine width="9rem" size="field" />}
  </div>;
}

export function RecordSkeletons({ cardClass, count = 2 }) {
  return <div className="gb-skeleton-records" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className={`${cardClass} gb-skeleton-lines`} key={index}>
      <SkeletonLine width={index % 2 ? '51%' : '65%'} size="label" />
      <SkeletonLine width="38%" /><SkeletonLine width="48%" />
    </div>)}
  </div>;
}
