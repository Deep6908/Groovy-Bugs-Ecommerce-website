import React, { useEffect, useRef } from 'react';
import CartPage from './CartPage';
export default function CartSidebar({ isOpen, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);
  return <dialog ref={ref} onCancel={onClose} onClose={onClose} className="bg-[#121018] text-white p-0 w-full max-w-xl max-h-[95vh] rounded-xl backdrop:bg-black/70">
    <button onClick={onClose} aria-label="Close cart" className="absolute right-4 top-4 z-10 bg-gray-800 p-2 rounded">Close</button>
    {isOpen && <CartPage onSaved={onClose} />}
  </dialog>;
}
