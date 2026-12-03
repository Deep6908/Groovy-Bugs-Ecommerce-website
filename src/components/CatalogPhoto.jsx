import React, { useState } from 'react';
import thumbnails from '../services/catalogThumbnails.json';

export default function CatalogPhoto({ src, sizes, onError, ...attributes }) {
  const [useOriginal, setUseOriginal] = useState(false);
  const resolution = !useOriginal && thumbnails[src];
  let srcSet;
  if (resolution) {
    const [originalWidth, ...widths] = resolution;
    const file = src.slice('/images/catalog/'.length);
    const candidates = widths.map(width => `${encodeURI(`/images/catalog-thumbnails/${width}/${file}.webp`)} ${width}w`);
    srcSet = [...candidates, `${encodeURI(src)} ${originalWidth}w`].join(', ');
  }
  const handleError = event => {
    if (srcSet && event.currentTarget.currentSrc !== event.currentTarget.src) setUseOriginal(true);
    else onError?.(event);
  };
  return <img {...attributes} src={src} srcSet={srcSet} sizes={srcSet ? sizes : undefined} onError={handleError} />;
}
