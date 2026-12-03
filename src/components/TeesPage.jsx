import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { productAPI } from "../services/api"; // Ensure this path is correct



const TeesPage = () => {
  const [teesProducts, setTeesProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fetchTees = async () => {
      setLoading(true); setError('');
      try {
        const products = await productAPI.getByCategory("Tees");
        setTeesProducts(products);
      } catch (err) {
        setError('Products could not load. Please retry.');
      } finally {
        setLoading(false);
      }
    };

    fetchTees();
  }, [attempt]);

  if (error) return <div className="text-white p-12" role="alert">{error} <button onClick={() => setAttempt(n => n + 1)}>Retry catalog</button></div>;

  if (loading) {
    return (
      <div className="bg-main-bg min-h-screen flex items-center justify-center">
        <div className="text-white text-2xl font-mono">Loading tees...</div>
      </div>
    );
  }

  return (
    <div className="bg-main-bg min-h-screen py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex justify-between items-center mb-12">
          <h1 className="text-4xl font-black text-white font-mono tracking-wider uppercase">
            TEES
          </h1>
          <div className="text-gray-400 font-mono">
            {teesProducts.length} products
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-8">
          {teesProducts.map(product => (
            (() => {
              const regularFitPrice = Number(product.price) || 0;


              return (
            <Link
              to={`/product/${product._id || product.id}`}
              key={product._id || product.id}
              className="group bg-gray-900 rounded-2xl overflow-hidden transition-all duration-300 hover:transform hover:scale-105 hover:shadow-2xl no-underline border border-gray-800 hover:border-main-purple"
            >
              <div className="aspect-square overflow-hidden bg-gray-800">
                <img
                  src={product.image}
                  alt={product.name}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                />
              </div>
              <div className="p-4">
                <h3 className="text-lg font-bold text-white mb-2 font-mono uppercase tracking-wide">
                  {product.name}
                </h3>
                <p className="text-gray-400 font-mono">
                  Starting item price: Rs. {regularFitPrice}.00
                </p>
                <p className="text-gray-400 font-mono">
                  Selected fit and final price confirmed directly
                </p>
                <p
                  style={{
                    color: product.inStock ? "green" : "red",
                    fontWeight: "bold",
                    marginBottom: "0.5rem",
                  }}
                >
                  {product.inStock ? "In Stock" : "Out of Stock"}
                </p>
              </div>
            </Link>
              );
            })()
          ))}
        </div>
      </div>
    </div>
  );
};

export default TeesPage;
