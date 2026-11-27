import { apiFetch } from "@/utils/apiFetch";
import { logger } from "@/utils/logger";
import { getSessionToken } from "@/utils/sessionToken";



import { useState, useRef, useEffect, useCallback } from "react";
import { ProductCard } from "@/components/ProductCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, PlusCircle, Barcode, Upload, Filter, ChevronLeft, ChevronRight, X, ClipboardCheck } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import useFetchProducts from "@/hooks/useFetchProducts";
import { OptimizedScanner } from "@/components/OptimizedScanner";
import { TopLoadingBar } from "@/components/TopLoadingBar";
import { toast } from "sonner";
import { CategorySelect } from "@/components/CategorySelect";
import { useAuth } from "@/contexts/AuthContext";

const Products = () => {
  const { can, user } = useAuth();
  const canManageNewProducts = can("new_products.manage");
  const canReadCatalog = can("catalog.read");
  const canWriteCatalog = can("catalog.write");
  // Use search params for persistent filters
  const [searchParams, setSearchParams] = useSearchParams();

  // Initialize state from URL or default
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || "");
  const [filters, setFilters] = useState({
    withoutBarcode: searchParams.get('withoutBarcode') === 'true',
    withoutCaseBarcode: searchParams.get('withoutCaseBarcode') === 'true',
    withoutRrp: searchParams.get('withoutRrp') === 'true',
    withoutImage: searchParams.get('withoutImage') === 'true',
    category: searchParams.get('category') || "",
  });
  
  // Available categories for filter dropdown
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  
  const [currentPage, setCurrentPage] = useState(
    parseInt(searchParams.get('page') || '1', 10)
  );
  const [itemsPerPage] = useState(10);
  const [isFilterDialogOpen, setIsFilterDialogOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isAddScannerOpen, setIsAddScannerOpen] = useState(false);
  const [isCaseBarcodeAddScannerOpen, setIsCaseBarcodeAddScannerOpen] = useState(false);
  
  // State for adding a new product
  const [addBarcode, setAddBarcode] = useState<string>("");
  const [addCaseBarcode, setAddCaseBarcode] = useState<string>("");
  const [productName, setProductName] = useState<string>("");
  const [caseSize, setCaseSize] = useState<string>("1");
  const [packetSize, setPacketSize] = useState<string>("1");
  const [retailSize, setRetailSize] = useState<string>("1");
  const [rrp, setRrp] = useState<string>("");
  const [category, setCategory] = useState<string>("");

  // Helper function to format price input (456 -> 4.56, 45 -> 0.45, 1 -> 0.01)
  const formatPriceInput = (value: string): string => {
    const digits = value.replace(/\D/g, '');
    if (!digits) return '';
    const num = parseInt(digits, 10);
    return (num / 100).toFixed(2);
  };

  // Handle price input change
  const handlePriceInputChange = (value: string, setter: (val: string) => void) => {
    const cleanValue = value.replace(/[^0-9]/g, '');
    const formatted = formatPriceInput(cleanValue);
    setter(formatted);
  };
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(false);
  const [pendingProducts, setPendingProducts] = useState<any[]>([]);
  const [addedProducts, setAddedProducts] = useState<any[]>([]);
  const [selectedPendingId, setSelectedPendingId] = useState<string | null>(null);
  const [pendingEdits, setPendingEdits] = useState<Record<string, {
    title?: string;
    barcode?: string;
    retailSize?: string;
    rrp?: string;
    caseSize?: string;
    packetSize?: string;
    caseBarcode?: string;
    category?: string;
  }>>({});
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [approvingPendingId, setApprovingPendingId] = useState<string | null>(null);
  const [isPendingDialogOpen, setIsPendingDialogOpen] = useState(false);
  const [scannedUnknownBarcode, setScannedUnknownBarcode] = useState<string>("");
  const [isQuickAddDialogOpen, setIsQuickAddDialogOpen] = useState(false);
  const [quickProductName, setQuickProductName] = useState<string>("");
  const [quickRetailSize, setQuickRetailSize] = useState<string>("");
  const [quickAddLoading, setQuickAddLoading] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRequestRef = useRef(0);
  const navigate = useNavigate();

  const fetchPendingProducts = useCallback(async () => {
    if (!canManageNewProducts) return;
    const requestId = ++pendingRequestRef.current;
    setPendingLoading(true);
    setPendingError(null);
    try {
      const authToken = getSessionToken();
      const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/products/pending-submissions`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
        credentials: 'include',
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load pending products (${response.status})`);
      }

      const data = await response.json();
      if (requestId !== pendingRequestRef.current) return;
      const pendingList = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data?.products)
            ? data.products
            : Array.isArray(data?.pendingProducts)
              ? data.pendingProducts
              : [];

      setPendingProducts(pendingList);
    } catch (error) {
      if (requestId !== pendingRequestRef.current) return;
      logger.error('Error fetching pending products:', error);
      setPendingProducts([]);
      setPendingError(error instanceof Error ? error.message : 'Failed to load pending products');
    } finally {
      if (requestId === pendingRequestRef.current) setPendingLoading(false);
    }
  }, [canManageNewProducts]);

  useEffect(() => {
    if (canManageNewProducts) {
      fetchPendingProducts();
    } else {
      setIsPendingDialogOpen(false);
      setPendingProducts([]);
      setAddedProducts([]);
      setPendingEdits({});
      setSelectedPendingId(null);
      setPendingError(null);
      setPendingLoading(false);
    }
    return () => { ++pendingRequestRef.current; };
  }, [canManageNewProducts, fetchPendingProducts]);

  useEffect(() => {
    if (isPendingDialogOpen) {
      fetchPendingProducts();
    }
  }, [isPendingDialogOpen, fetchPendingProducts]);

  const approvePendingProduct = async (product: any) => {
    if (!canManageNewProducts) return;
    const productId = product.id as string;
    if (approvingPendingId) return;
    setApprovingPendingId(productId);
    try {
      const edits = pendingEdits[productId] || {};
      const normalizedCategory = (edits.category ?? product.category ?? '').trim();
      const approvedCategory = normalizedCategory && normalizedCategory !== 'USER_SUBMITTED_PENDING'
        ? normalizedCategory
        : 'Uncategorized';
      const authToken = getSessionToken();
      const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/products/pending-submissions/${productId}/approve`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
        credentials: 'include',
        body: JSON.stringify({
          title: edits.title ?? product.title,
          barcode: edits.barcode ?? product.barcode,
          retailSize: edits.retailSize ?? product.retailSize,
          rrp: edits.rrp ?? product.rrp,
          caseSize: edits.caseSize ?? product.caseSize,
          packetSize: edits.packetSize ?? product.packetSize,
          caseBarcode: edits.caseBarcode ?? product.caseBarcode,
          category: approvedCategory,
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to approve product');
      }

      toast.success('Product approved and moved to database');
      const approvedSnapshot = {
        ...product,
        title: edits.title ?? product.title,
        barcode: edits.barcode ?? product.barcode,
        retailSize: edits.retailSize ?? product.retailSize,
        rrp: edits.rrp ?? product.rrp,
        caseSize: edits.caseSize ?? product.caseSize,
        packetSize: edits.packetSize ?? product.packetSize,
        caseBarcode: edits.caseBarcode ?? product.caseBarcode,
        category: approvedCategory,
      };

      setAddedProducts((prev) => [approvedSnapshot, ...prev]);
      // Optimistic UI: remove immediately from pending list
      setPendingProducts((prev) => prev.filter((item) => item.id !== productId));
      setPendingEdits((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      // Keep data in sync in background
      fetchPendingProducts();
      refetch();
    } catch (error) {
      logger.error('Error approving product:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to approve product');
    } finally {
      setApprovingPendingId(null);
    }
  };

  const updatePendingEdit = (productId: string, field: string, value: string) => {
    if (!canManageNewProducts) return;
    setPendingEdits((prev) => ({
      ...prev,
      [productId]: {
        ...prev[productId],
        [field]: value,
      },
    }));
  };

  const togglePendingDetails = (productId: string) => {
    if (!canManageNewProducts) return;
    setSelectedPendingId((prev) => (prev === productId ? null : productId));
  };

  const pendingList = pendingProducts.filter((product) => !product.alreadyAdded);
  const addedList = [...pendingProducts.filter((product) => product.alreadyAdded), ...addedProducts].reduce(
    (acc: any[], product) => {
      if (!acc.some((item) => item.id === product.id)) {
        acc.push(product);
      }
      return acc;
    },
    []
  );

  // Image compression function
  const compressImage = (file: File, maxWidth = 800, maxHeight = 800, quality = 0.8): Promise<File> => {
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      const img = new Image();
      
      img.onload = () => {
        // Calculate new dimensions
        let { width, height } = img;
        
        if (width > height) {
          if (width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = (width * maxHeight) / height;
            height = maxHeight;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        
        // Draw and compress
        ctx.drawImage(img, 0, 0, width, height);
        
        canvas.toBlob(
          (blob) => {
            if (blob) {
              const compressedFile = new File([blob], file.name, {
                type: 'image/jpeg',
                lastModified: Date.now(),
              });
              resolve(compressedFile);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          quality
        );
      };
      
      img.src = URL.createObjectURL(file);
    });
  };

  // Update search params whenever filters or search changes
  useEffect(() => {
    const params = new URLSearchParams();
    
    if (searchQuery) params.set('search', searchQuery);
    if (currentPage > 1) params.set('page', currentPage.toString());
    
    // Add filters to URL
    Object.entries(filters).forEach(([key, value]) => {
      if (value === true) {
        params.set(key, 'true');
      } else if (typeof value === 'string' && value.trim()) {
        params.set(key, value.trim());
      }
    });

    setSearchParams(params);
  }, [searchQuery, filters, currentPage]);

  // Fetch available categories for filter dropdown
  useEffect(() => {
    if (!canReadCatalog && !canManageNewProducts) return;
    const fetchProductFilters = async () => {
      try {
        const auth_token = getSessionToken();
        const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/productFilters`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            ...(auth_token && { Authorization: `Bearer ${auth_token}` }),
          },
          credentials: 'include'
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.categories) {
            setAvailableCategories(data.categories);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch product filters:", error);
      }
    };
    
    fetchProductFilters();
  }, [canReadCatalog, canManageNewProducts]);

  // Updated hook to use filters and pagination
  const { products, loading, error, pagination, refetch } = useFetchProducts(
    searchQuery, 
    filters, 
    currentPage, 
    itemsPerPage,
    canReadCatalog
  );

  // Handle scanning for navigation - now searches DB and shows results
  const handleScanForNavigation = async (err: any, result: any) => {
    if (!result?.text) return;

    const scannedBarcode = String(result.text).trim();
    setIsScannerOpen(false);

    try {
      const authToken = getSessionToken();
      const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/products/barcode/${encodeURIComponent(scannedBarcode)}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
        credentials: 'include',
      });

      if (response.ok) {
        setSearchQuery(scannedBarcode);
        setCurrentPage(1);
        setScannedUnknownBarcode("");
        toast.success(`Product found for barcode: ${scannedBarcode}`);
        return;
      }

      if (response.status === 404) {
        setScannedUnknownBarcode(scannedBarcode);
        setQuickProductName("");
        setQuickRetailSize("");
        setIsQuickAddDialogOpen(true);
        toast.info(`Barcode not found: ${scannedBarcode}`);
        return;
      }

      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Barcode search failed');
    } catch (error) {
      logger.error('Error searching scanned barcode:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to search barcode');
    }
  };

  const handleQuickAddUnknownProduct = async () => {
    if (!scannedUnknownBarcode || !quickProductName.trim() || !quickRetailSize.trim()) {
      toast.error('Please enter name and size');
      return;
    }

    setQuickAddLoading(true);
    try {
      const authToken = getSessionToken();
      const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/products/quick-add`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
        credentials: 'include',
        body: JSON.stringify({
          barcode: scannedUnknownBarcode,
          title: quickProductName,
          retailSize: quickRetailSize,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to add product');
      }

      toast.success('New product added to Unknown Shop and pending review');
      setIsQuickAddDialogOpen(false);
      setSearchQuery(scannedUnknownBarcode);
      setCurrentPage(1);
      setScannedUnknownBarcode("");
      setQuickProductName("");
      setQuickRetailSize("");
      await fetchPendingProducts();
      refetch();
    } catch (error) {
      logger.error('Error quick-adding unknown product:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to add new product');
    } finally {
      setQuickAddLoading(false);
    }
  };

  // Handle scanning for adding a product
  const handleScanForAddProduct = (err: any, result: any) => {
    if (result) {
      setIsAddScannerOpen(false);
      setAddBarcode(result.text);
    }
  };

  // Handle scanning for adding a product case barcode
  const handleScanForAddCaseBarcode = (err: any, result: any) => {
    if (result) {
      setIsCaseBarcodeAddScannerOpen(false);
      setAddCaseBarcode(result.text);
    }
  };

  // Toggle filter status
  const toggleFilter = (filterName: keyof typeof filters) => {
    setFilters((prev) => ({
      ...prev,
      [filterName]: !prev[filterName],
    }));
  };

  // Handle applying filters
  const applyFilters = () => {
    setIsFilterDialogOpen(false);
    setCurrentPage(1); // Reset to first page when applying new filters
  };

  // Clear all filters
  const clearFilters = () => {
    setFilters({
      withoutBarcode: false,
      withoutCaseBarcode: false,
      withoutRrp: false,
      withoutImage: false,
      category: "",
    });
    setCurrentPage(1); // Reset to first page
    setSearchQuery(''); // Clear search query
  };

  // Calculate active filters count (count non-empty filters)
  const activeFiltersCount = Object.values(filters).filter(value => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.trim() !== '';
    return false;
  }).length;

  // Pagination handlers
  const goToPage = (page: number) => {
    setCurrentPage(page);
    window.scrollTo(0, 0); // Scroll to top when changing page
  };

  const goToPrevPage = () => {
    if (currentPage > 1) {
      goToPage(currentPage - 1);
    }
  };

  const goToNextPage = () => {
    if (currentPage < pagination.totalPages) {
      goToPage(currentPage + 1);
    }
  };

  // Generate page numbers
  const getPageNumbers = () => {
    const pageNumbers = [];
    const maxPagesToShow = 5; // Show max 5 page numbers
    
    let startPage = Math.max(1, currentPage - Math.floor(maxPagesToShow / 2));
    let endPage = Math.min(pagination.totalPages, startPage + maxPagesToShow - 1);
    
    // Adjust startPage if endPage is at max
    if (endPage === pagination.totalPages) {
      startPage = Math.max(1, endPage - maxPagesToShow + 1);
    }
    
    for (let i = startPage; i <= endPage; i++) {
      pageNumbers.push(i);
    }
    
    return pageNumbers;
  };

  // Handle image selection
  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      
      // Check if file is an image
      if (!file.type.startsWith('image/')) {
        alert("Please select a valid image file");
        return;
      }
      
      try {
        // Compress the image
        const compressedFile = await compressImage(file);
        setSelectedImage(compressedFile);
        
        // Create preview
        const reader = new FileReader();
        reader.onloadend = () => {
          setImagePreview(reader.result as string);
        };
        reader.readAsDataURL(compressedFile);
        
      } catch (error) {
        logger.error('Error compressing image:', error);
        alert("Failed to process image. Using original.");
        setSelectedImage(file);
        
        // Create preview with original file
        const reader = new FileReader();
        reader.onloadend = () => {
          setImagePreview(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  // Trigger file input click
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  // Handle removing the selected image
  const handleRemoveImage = () => {
    setSelectedImage(null);
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Handle form submission
  const handleSubmit = async () => {
    if (!addBarcode || !productName || !packetSize) {
      alert("Please fill in all required fields");
      return;
    }

    // Close dialog immediately and clear form
    const formData = new FormData();
    formData.append("title", productName.toUpperCase());
    formData.append("rrp", rrp);
    formData.append("caseSize", caseSize);
    formData.append("packetSize", packetSize);
    formData.append("retailSize", retailSize);
    formData.append("barcode", addBarcode);
    formData.append("caseBarcode", addCaseBarcode);
    formData.append("category", category);
    
    if (selectedImage) {
      formData.append("image", selectedImage);
    }

    // Reset form immediately
    setAddBarcode("");
    setAddCaseBarcode("");
    setProductName("");
    setCaseSize("1");
    setPacketSize("1");
    setRetailSize("1");
    setRrp("");
    setCategory("");
    setSelectedImage(null);
    setImagePreview(null);
    
    // Start the loading bar
    setUploadProgress(true);

    // Submit in background without blocking UI
    try {
      const authToken = getSessionToken();
      const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"}/addproduct`, {
        method: "POST",
        body: formData,
        headers: {
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
         credentials: 'include'
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to add product");
      }

      // Success feedback
      toast.success("Product added successfully!");
    } catch (error) {
      logger.error("Error adding product:", error);
      toast.error(error instanceof Error ? error.message : "Failed to add product");
    } finally {
      setUploadProgress(false);
    }
  };

  return (
    <>
      <TopLoadingBar isLoading={uploadProgress} />
      <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
        <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-1 sm:mb-2 text-gray-900 dark:text-white">Products</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {canReadCatalog ? 'Browse and manage your product inventory' : 'Review customer-submitted products and add them to the database'}
            </p>
          </div>

          {/* Add Product Modal */}
          <div className="flex items-center gap-2">
          {user?.userType === 'ADMIN' && <Button variant="outline" size="sm" onClick={() => navigate('/products/unused')}>Unused products</Button>}
          {canManageNewProducts && <Button variant="outline" size="sm" onClick={() => setIsPendingDialogOpen(true)}>
            <ClipboardCheck className="mr-2 h-4 w-4" />
            New Products ({pendingProducts.length})
          </Button>}

          {canWriteCatalog && <Dialog>
            <DialogTrigger asChild>
              <Button className="w-full md:w-auto">
                <PlusCircle className="mr-2 h-4 w-4" />
                Add Product
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] max-w-md mx-auto">
              <DialogHeader>
                <DialogTitle>Add New Product</DialogTitle>
                <DialogDescription>
                  Create a new product by filling in the details below.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Product Name</label>
                    <Input
                      placeholder="Enter product name"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value.toUpperCase())}
                      className="uppercase"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Barcode</label>
                    <div className="relative">
                      <Input
                        placeholder="Scan or enter barcode"
                        value={addBarcode}
                        onChange={(e) => setAddBarcode(e.target.value)}
                      />
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                        onClick={() => setIsAddScannerOpen(true)}
                      >
                        <Barcode className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Case Barcode (Optional)</label>
                    <div className="relative">
                      <Input
                        placeholder="Case barcode"
                        value={addCaseBarcode}
                        onChange={(e) => setAddCaseBarcode(e.target.value)}
                      />
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                        onClick={() => setIsCaseBarcodeAddScannerOpen(true)}
                      >
                        <Barcode className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Case Size</label>
                    <Input
                      placeholder="1"
                      value={caseSize}
                      onChange={(e) => setCaseSize(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Packet Size</label>
                    <Input
                      placeholder="1"
                      value={packetSize}
                      onChange={(e) => setPacketSize(e.target.value)}
                    />
                  </div>
                  {/* Retail Size hidden per client request */}
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">RRP (e.g. 456 = £4.56)</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">£</span>
                      <Input
                        className="pl-7"
                        placeholder="0.00"
                        value={rrp}
                        onChange={(e) => handlePriceInputChange(e.target.value, setRrp)}
                        inputMode="numeric"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 mb-1 block">Category</label>
                    <CategorySelect
                      value={category}
                      onChange={setCategory}
                      placeholder="Select category..."
                    />
                  </div>
                </div>

                {/* Image Upload */}
                <div className="flex items-center space-x-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageChange}
                    accept="image/*"
                    className="hidden"
                  />
                  <Button 
                    variant="outline" 
                    onClick={handleUploadClick}
                    className="w-full"
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    {selectedImage ? 'Change Image' : 'Upload Image'}
                  </Button>
                </div>

                {imagePreview && (
                  <div className="mt-2 flex justify-center relative">
                    <div className="relative">
                      <img 
                        src={imagePreview} 
                        alt="Product Preview" 
                        className="max-h-40 max-w-full object-contain rounded"
                      />
                      <Button
                        variant="destructive"
                        size="sm"
                        className="absolute top-1 right-1 h-6 w-6 p-0 rounded-full"
                        onClick={handleRemoveImage}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                )}

                <DialogClose asChild>
                  <Button 
                    className="w-full" 
                    onClick={handleSubmit}
                  >
                    Add Product
                  </Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>}
          </div>
        </div>

        {/* Search Bar with Barcode Scanner and Filter */}
        {canReadCatalog && <>
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
          <div className="relative flex-grow">
            <Search className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
            <Input
              placeholder="Search products..."
              className="pl-10 w-full"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Button 
            variant="outline" 
            onClick={() => setIsScannerOpen(true)}
            className="md:w-auto"
          >
            <Barcode className="mr-2 h-5 w-5" />
            Scan
          </Button>
          <Button 
            variant={activeFiltersCount > 0 ? "default" : "outline"}
            onClick={() => setIsFilterDialogOpen(true)}
            className="md:w-auto relative"
          >
            <Filter className="mr-2 h-5 w-5" />
            Filter
            {activeFiltersCount > 0 && (
              <span className="absolute -top-2 -right-2 bg-primary text-primary-foreground rounded-full w-5 h-5 flex items-center justify-center text-xs">
                {activeFiltersCount}
              </span>
            )}
          </Button>
          {scannedUnknownBarcode && (
            <Button
              variant="secondary"
              onClick={() => setIsQuickAddDialogOpen(true)}
              className="md:w-auto"
            >
              <PlusCircle className="mr-2 h-4 w-4" />
              Add New Product
            </Button>
          )}
        </div>

        {/* Active Filters Summary */}
        {activeFiltersCount > 0 && (
          <div className="bg-muted p-2 rounded-md flex flex-wrap gap-2 items-center text-sm">
            <span className="font-medium">Active filters:</span>
            {filters.withoutBarcode && (
              <span className="bg-primary/10 text-primary px-2 py-1 rounded-md">Without barcode</span>
            )}
            {filters.withoutCaseBarcode && (
              <span className="bg-primary/10 text-primary px-2 py-1 rounded-md">Without case barcode</span>
            )}
            {filters.withoutRrp && (
              <span className="bg-primary/10 text-primary px-2 py-1 rounded-md">Without RRP</span>
            )}
            {filters.withoutImage && (
              <span className="bg-primary/10 text-primary px-2 py-1 rounded-md">Without image</span>
            )}
            {filters.category && (
              <span className="bg-primary/10 text-primary px-2 py-1 rounded-md">Category: {filters.category}</span>
            )}
            <Button variant="ghost" size="sm" onClick={clearFilters} className="ml-auto">
              Clear all
            </Button>
          </div>
        )}

        {/* Display Products */}
        <div className="flex flex-col space-y-4">
          {loading && <p className="text-center py-4">Loading...</p>}
          {error && <p className="text-red-500 text-center py-4">{error}</p>}
          {products.length === 0 && !loading && !error && (
            <p className="text-center py-8 text-muted-foreground">No products found</p>
          )}
          {products.map((product) => (
            <ProductCard key={product.id} {...product} onProductUpdated={refetch} />
          ))}
        </div>

       {/* Pagination Controls */}
       {pagination.totalPages > 1 && (
          <div className="flex justify-center items-center space-x-1 py-4">
            <Button
              variant="outline"
              size="sm"
              onClick={goToPrevPage}
              disabled={currentPage === 1}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            
            {getPageNumbers().map(pageNum => (
              <Button
                key={pageNum}
                variant={pageNum === currentPage ? "default" : "outline"}
                size="sm"
                onClick={() => goToPage(pageNum)}
                className="w-8 h-8 p-0"
              >
                {pageNum}
              </Button>
            ))}
            
            <Button
              variant="outline"
              size="sm"
              onClick={goToNextPage}
              disabled={currentPage === pagination.totalPages}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
        
        {/* Pagination Summary */}
        {pagination.total > 0 && (
          <div className="text-center text-sm text-muted-foreground">
            Showing {((currentPage - 1) * pagination.limit) + 1} to {Math.min(currentPage * pagination.limit, pagination.total)} of {pagination.total} products
          </div>
        )}
        </>}
      </div>

      {/* Barcode Scanner Modal for Navigation */}
      {isScannerOpen && (
        <Dialog open={isScannerOpen} onOpenChange={setIsScannerOpen}>
          <DialogContent className="flex flex-col items-center w-[95vw] max-w-md mx-auto">
            <DialogHeader>
              <DialogTitle>Scan Barcode</DialogTitle>
              <DialogDescription>
                Point your camera at a product barcode to search for it.
              </DialogDescription>
            </DialogHeader>
            <div className="w-full max-w-full overflow-hidden">
              <OptimizedScanner
                width="100%"
                height={250}
                onScan={(result) => handleScanForNavigation(null, { text: result })}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Barcode Scanner Modal for Add Product */}
      {isAddScannerOpen && (
        <Dialog open={isAddScannerOpen} onOpenChange={setIsAddScannerOpen}>
          <DialogContent className="flex flex-col items-center w-[95vw] max-w-md mx-auto">
            <DialogHeader>
              <DialogTitle>Scan Product Barcode</DialogTitle>
              <DialogDescription>
                Scan the product barcode to auto-fill the barcode field.
              </DialogDescription>
            </DialogHeader>
            <div className="w-full max-w-full overflow-hidden">
              <OptimizedScanner
                width="100%"
                height={250}
                onScan={(result) => handleScanForAddProduct(null, { text: result })}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Case Barcode Scanner Modal for Add Product */}
      {isCaseBarcodeAddScannerOpen && (
        <Dialog open={isCaseBarcodeAddScannerOpen} onOpenChange={setIsCaseBarcodeAddScannerOpen}>
          <DialogContent className="flex flex-col items-center w-[95vw] max-w-md mx-auto">
            <DialogHeader>
              <DialogTitle>Scan Case Barcode</DialogTitle>
              <DialogDescription>
                Scan the case barcode to auto-fill the case barcode field.
              </DialogDescription>
            </DialogHeader>
            <div className="w-full max-w-full overflow-hidden">
              <OptimizedScanner
                width="100%"
                height={250}
                onScan={(result) => handleScanForAddCaseBarcode(null, { text: result })}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Filter Dialog */}
      <Dialog open={isFilterDialogOpen} onOpenChange={setIsFilterDialogOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto">
          <DialogHeader>
            <DialogTitle>Filter Products</DialogTitle>
            <DialogDescription>
              Apply filters to narrow down the product list.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="withoutBarcode" 
                  checked={filters.withoutBarcode}
                  onCheckedChange={() => toggleFilter('withoutBarcode')}
                />
                <label 
                  htmlFor="withoutBarcode" 
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Products without barcode
                </label>
              </div>
              
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="withoutCaseBarcode" 
                  checked={filters.withoutCaseBarcode}
                  onCheckedChange={() => toggleFilter('withoutCaseBarcode')}
                />
                <label 
                  htmlFor="withoutCaseBarcode" 
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Products without case barcode
                </label>
              </div>
              
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="withoutRrp" 
                  checked={filters.withoutRrp}
                  onCheckedChange={() => toggleFilter('withoutRrp')}
                />
                <label 
                  htmlFor="withoutRrp" 
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Products without RRP
                </label>
              </div>
              
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="withoutImage" 
                  checked={filters.withoutImage}
                  onCheckedChange={() => toggleFilter('withoutImage')}
                />
                <label 
                  htmlFor="withoutImage" 
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Products without images
                </label>
              </div>
              
              {/* Category Filter Dropdown */}
              <div className="space-y-2">
                <label className="text-sm font-medium leading-none">
                  Category
                </label>
                <select
                  value={filters.category}
                  onChange={(e) => setFilters(prev => ({ ...prev, category: e.target.value }))}
                  className="w-full h-9 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                >
                  <option value="">All Categories</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={clearFilters} className="w-full sm:w-auto">
              Clear Filters
            </Button>
            <Button onClick={applyFilters} className="w-full sm:w-auto">
              Apply Filters
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canManageNewProducts && <Dialog open={isPendingDialogOpen} onOpenChange={setIsPendingDialogOpen}>
        <DialogContent className="w-[95vw] max-w-2xl mx-auto">
          <DialogHeader>
            <DialogTitle>New Products From Scanner</DialogTitle>
            <DialogDescription>
              These are products users added from barcode scan when not found.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6 max-h-[60vh] overflow-y-auto">
            {pendingLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
            {!pendingLoading && pendingError && (
              <p className="text-sm text-red-600">{pendingError}</p>
            )}
            {!pendingLoading && !pendingError && pendingList.length === 0 && (
              <p className="text-sm text-muted-foreground">No pending products.</p>
            )}

            {!pendingLoading && !pendingError && pendingList.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Pending Products</p>
                {pendingList.map((product) => (
                  <div key={product.id} className="border rounded-md p-3 flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => togglePendingDetails(product.id)}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-left"
                    >
                      <div>
                        <p className="font-semibold">{product.title}</p>
                        <p className="text-xs text-muted-foreground">Barcode: {product.barcode || 'N/A'}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {selectedPendingId === product.id ? 'Hide details' : 'Edit & save'}
                      </span>
                    </button>

                    {selectedPendingId === product.id && (
                    <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Product Name</label>
                        <Input
                          value={pendingEdits[product.id]?.title ?? product.title ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'title', e.target.value.toUpperCase())}
                          className="uppercase"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Barcode</label>
                        <Input
                          value={pendingEdits[product.id]?.barcode ?? product.barcode ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'barcode', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Retail Size</label>
                        <Input
                          value={pendingEdits[product.id]?.retailSize ?? product.retailSize ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'retailSize', e.target.value.toUpperCase())}
                          className="uppercase"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">RRP (e.g. 456 = £4.56)</label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">£</span>
                          <Input
                            className="pl-7"
                            placeholder="0.00"
                            value={pendingEdits[product.id]?.rrp ?? product.rrp ?? ''}
                            onChange={(e) => handlePriceInputChange(e.target.value, (val) => updatePendingEdit(product.id, 'rrp', val))}
                            inputMode="numeric"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Case Size</label>
                        <Input
                          value={pendingEdits[product.id]?.caseSize ?? product.caseSize ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'caseSize', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Packet Size</label>
                        <Input
                          value={pendingEdits[product.id]?.packetSize ?? product.packetSize ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'packetSize', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Case Barcode</label>
                        <Input
                          value={pendingEdits[product.id]?.caseBarcode ?? product.caseBarcode ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'caseBarcode', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-600 mb-1 block">Category</label>
                        <select
                          value={pendingEdits[product.id]?.category ?? product.category ?? ''}
                          onChange={(e) => updatePendingEdit(product.id, 'category', e.target.value)}
                          className="w-full h-9 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                        >
                          <option value="">Uncategorized</option>
                          {availableCategories.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        onClick={() => approvePendingProduct(product)}
                        disabled={approvingPendingId === product.id}
                      >
                        {approvingPendingId === product.id ? 'Adding...' : 'Save To Database'}
                      </Button>
                    </div>
                    </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {!pendingLoading && !pendingError && addedList.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Added Products</p>
                {addedList.map((product) => (
                  <div key={product.id} className="border rounded-md p-3">
                    <p className="font-semibold">{product.title}</p>
                    <p className="text-xs text-muted-foreground">Barcode: {product.barcode || 'N/A'}</p>
                    <p className="text-xs text-muted-foreground">Size: {product.retailSize || 'N/A'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>}

      <Dialog open={isQuickAddDialogOpen} onOpenChange={setIsQuickAddDialogOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto">
          <DialogHeader>
            <DialogTitle>Add New Product</DialogTitle>
            <DialogDescription>
              Barcode was not found. Enter name and size to create it under Unknown Shop.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Barcode</label>
              <Input value={scannedUnknownBarcode} readOnly />
            </div>

            <div>
              <label className="text-xs text-gray-600 mb-1 block">Product Name</label>
              <Input
                placeholder="Enter product name"
                value={quickProductName}
                onChange={(e) => setQuickProductName(e.target.value.toUpperCase())}
                className="uppercase"
              />
            </div>

            <div>
              <label className="text-xs text-gray-600 mb-1 block">Size</label>
              <Input
                placeholder="e.g. 500ML or 1KG"
                value={quickRetailSize}
                onChange={(e) => setQuickRetailSize(e.target.value.toUpperCase())}
                className="uppercase"
              />
            </div>

            <Button className="w-full" onClick={handleQuickAddUnknownProduct} disabled={quickAddLoading}>
              {quickAddLoading ? 'Adding...' : 'Add Product'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      </div>
    </>
  );
};

export default Products;
