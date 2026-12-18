import React, { useId, useRef } from 'react';
import { X } from 'lucide-react';

const regular = {
  title: 'Regular Fit T-shirts / Polos',
  sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'],
  rows: [
    ['Chest', [34, 36, 38, 40, 42, 44, 46]],
    ['Length', [24, 25, 26, 27, 28, 29, 30]],
    ['Sleeve length', [7.5, 8, 8, 8.5, 8.5, 9, 10]],
    ['Shoulder', [15.5, 16, 17, 17.5, 18, 19, 20]],
  ],
};
const charts = {
  'regular-tee': regular,
  'polo-tee': regular,
  'oversized-tee': {
    title: 'Oversized T-shirts',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    rows: [
      ['Chest', [42, 44, 46, 48, 50]],
      ['Length', [27.5, 28, 28.5, 29, 29.5]],
      ['Shoulder', [20, 21, 22, 23, 24]],
      ['Sleeve Length', [8.5, 9, 9.5, 10, 10.5]],
    ],
  },
  'crop-top': {
    title: 'Crop Tops',
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    rows: [
      ['Chest', [32, 34, 36, 38, 40, 42]],
      ['Length', [16, 17, 18, 19, 20, 21]],
    ],
    note: 'The supplier chart gives chest and length only.',
  },
};

export default function ApparelSizeGuide({ type, labelId, sizeInputId }) {
  const trigger = useRef(null);
  const dialog = useRef(null);
  const close = useRef(null);
  const titleId = useId();
  const chart = charts[type];
  if (!chart) return null;

  return <>
    <div className="gb-size-row">
      {sizeInputId ? <label htmlFor={sizeInputId}>Size</label> : <span id={labelId}>Size</span>}
      <button ref={trigger} className="gb-text-link" type="button" aria-haspopup="dialog" onClick={() => {
        dialog.current.showModal();
        close.current.focus({ preventScroll: true });
      }}>Size guide</button>
    </div>
    <dialog ref={dialog} className="gb-size-guide" aria-labelledby={titleId}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <header>
        <h2 id={titleId}>{chart.title}</h2>
        <button ref={close} type="button" aria-label="Close size guide" onClick={() => dialog.current.close()}><X size={22} aria-hidden="true" /></button>
      </header>
      <div className="gb-size-guide-body" role="region" aria-label="Size measurements" tabIndex={0}>
        <p className="gb-muted">Measurement units are awaiting supplier confirmation.{chart.note && ` ${chart.note}`}</p>
        <p className="gb-size-guide-scroll-hint gb-muted">Scroll across to see more sizes.</p>
        <div className="gb-size-guide-table" role="region" aria-label="Measurements by size" tabIndex={0}>
          <table aria-label={`${chart.title} measurements`}>
            <thead><tr><th scope="col">Measure</th>{chart.sizes.map(size => <th scope="col" key={size}>{size}</th>)}</tr></thead>
            <tbody>{chart.rows.map(([name, values]) => <tr key={name}>
              <th scope="row">{name}</th>{values.map((value, index) => <td key={chart.sizes[index]}>{value}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
      </div>
    </dialog>
  </>;
}
