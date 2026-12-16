export function authReturn(values) {
  if (!values.length) return undefined;
  if (values.length !== 1) return '/';
  const [destination] = values;
  try {
    decodeURI(destination);
    const url = new URL(destination, window.location.origin);
    if (destination === '/admin/orders' + url.search || destination === '/cart/review' ||
      /^\/order-confirmation\/[a-f\d]{24}$/u.test(destination)) return destination;
  } catch {
    return '/';
  }
  return '/';
}

export const authLink = (path, destination) => destination ? `${path}?${new URLSearchParams({ returnTo: destination })}` : path;
