import { apiFetch } from "@/utils/apiFetch";
import { logger } from "@/utils/logger";
import { getSessionToken } from "@/utils/sessionToken";

import { useState, useEffect } from "react";

const useFetchShopById = (shopId: string) => {
  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchShop = async () => {
      try {
        setLoading(true);
        const auth_token =  getSessionToken();
        const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/getshop/${shopId}`,{
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            ...(auth_token && { Authorization: `Bearer ${auth_token}` }),
          },
           credentials: 'include'
        });
        if (!response.ok) {
          throw new Error(`Failed to fetch shop with ID: ${shopId}`);
        }
        const data = await response.json();
        setShop(data);
        // logger.log(data);
      } catch (err: any) {
        setError(err.message || "An error occurred while fetching the shop.");
      } finally {
        setLoading(false);
      }
    };

    if (shopId) {
      fetchShop();
    }
  }, [shopId]);

  return { shop, loading, error };
};

export default useFetchShopById;
