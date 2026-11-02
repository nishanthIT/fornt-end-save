import { apiFetch } from "@/utils/apiFetch";
import { getSessionToken } from "@/utils/sessionToken";
import { useState, useEffect } from "react";

const useFetchShops = () => {
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchShops = async () => {
      try {
        const authToken = getSessionToken();
        // Correctly fetch only WHOLESALE shops for the admin dashboard
        const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/getAllshop?shopType=WHOLESALE`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            ...(authToken && { Authorization: `Bearer ${authToken}` }),
          },
          credentials: 'include'
        });
        if (!response.ok) {
          throw new Error("Failed to fetch shops");
        }
        const data = await response.json();
        setShops(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchShops();
  }, []);

  return { shops, loading, error };
};

export default useFetchShops;
