import { useState, useEffect, useMemo, useRef } from 'react';
import {
  useUpdateProductMutation,
  useDeleteProductMutation,
  useGetProductQuery,
} from '../store/api/productApi';
import { useGetCategoryHierarchyQuery } from '../store/api/categoryApi';
import { useGetCoClientsQuery } from '../store/api/coClientApi';
import InfiniteSelect from '../components/InfiniteSelect';
import ReusableTable, { Column } from '../components/ReusableTable';
import Modal from '../components/Modal';
import { useConfirmDialog } from '../components/ConfirmDialog';
import { Product, UpdateProductDto } from '../types';
import { Edit, Trash2, X, Upload, Eye, Package, Monitor, Smartphone, Heart, ShoppingCart, Loader2 } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { Link, useSearchParams } from 'react-router-dom';
import ProductStatusControl from '../features/products/ProductStatusControl';
import { formatTnd, splitCommission, toMillimes } from '../lib/money';
import { apiErrorMessage } from '../lib/apiError';
import ExcelButton from '../components/ExcelButton';
import ProductAssistant, { type ProductAiResult } from '../features/products/ProductAssistant';
import ProductDetailSheet from '../features/products/ProductDetailSheet';
import PhotoSlots, { MAX_PHOTOS, useFileUrls, type PhotoSlot } from '../components/PhotoSlots';
import { uploadUrl } from '../lib/apiBase';
import QuickCreate from '../features/products/QuickCreate';
import { useCreateCategoryMutation } from '../store/api/categoryApi';
import { useCreateSubCategoryMutation } from '../store/api/subCategoryApi';
import { useCreateSubSubCategory1Mutation } from '../store/api/subSubCategoryApi';
import ProductsList from '../features/products/ProductsList';
import { COMMISSION_VALUES, DEFAULT_COMMISSION } from '../lib/commission';
import { setNativeValue } from '../lib/speech';
import RefineDescriptionButton from '../features/products/RefineDescriptionButton';
import { useSearchParamSeed } from '../hooks/useSearchParamSeed';

const ProductsPage = () => {
  const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  useSearchParamSeed((value) => {
    setSearch(value);
    setPage(1);
  });
  const [statusFilter, setStatusFilter] = useState<'' | 'EN_VENTE' | 'VENDU' | 'RETIRE'>('');
  const contractFilter = searchParams.get('contrat') ?? '';
  const [categoryFilter, setCategoryFilter] = useState('');
  const [isDepotFilter, setIsDepotFilter] = useState<boolean | undefined>(undefined);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [photos, setPhotos] = useState<(string | File)[]>([]); // Can be base64 previews or File objects
  const [existingPhotos, setExistingPhotos] = useState<any[]>([]); // Photos from server
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]); // deleted on save
  const [loadingPhotos, setLoadingPhotos] = useState(false); // existing photos being fetched (edit)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null); // 0–100 while sending new photos
  const [depotPercentage, setDepotPercentage] = useState<number>(0);
  const [surcharge, setSurcharge] = useState<number>(0);
  const [isDepot, setIsDepot] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState<string>('');
  const [selectedSubSubCategory1Id, setSelectedSubSubCategory1Id] = useState<string>('');
  const [selectedSubSubCategory2Id, setSelectedSubSubCategory2Id] = useState<string>('');
  const [selectedSubSubCategory3Id, setSelectedSubSubCategory3Id] = useState<string>('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedSubCategoryIds, setSelectedSubCategoryIds] = useState<string[]>([]);
  const [selectedSubSubCategory1Ids, setSelectedSubSubCategory1Ids] = useState<string[]>([]);
  const [selectedSubSubCategory2Ids, setSelectedSubSubCategory2Ids] = useState<string[]>([]);
  const [selectedSubSubCategory3Ids, setSelectedSubSubCategory3Ids] = useState<string[]>([]);
  const [selectedCoClientId, setSelectedCoClientId] = useState<string>('');
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [previewMode, setPreviewMode] = useState<'web' | 'mobile'>('web');
  const [prefillName, setPrefillName] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);


  const { data: categoryHierarchy = [], isLoading: categoriesLoading } = useGetCategoryHierarchyQuery();
  const selectedCategories = categoryHierarchy.filter((category) => selectedCategoryIds.includes(category.id));
  const allCategories = categoryHierarchy;
  const allFilterCategories = categoryHierarchy;
  const allSubCategories = selectedCategories.flatMap((category) => category.subCategories ?? []).filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index);
  const selectedSubCategories = allSubCategories.filter((item) => selectedSubCategoryIds.includes(item.id));
  const allSubSubCategories1 = selectedSubCategories.flatMap((item) => item.subSubCategories1 ?? []).filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index);
  const selectedSubSubCategories1 = allSubSubCategories1.filter((item) => selectedSubSubCategory1Ids.includes(item.id));
  const allSubSubCategories2 = selectedSubSubCategories1.flatMap((item) => item.subSubCategories2 ?? []).filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index);
  const selectedSubSubCategories2 = allSubSubCategories2.filter((item) => selectedSubSubCategory2Ids.includes(item.id));
  const allSubSubCategories3 = selectedSubSubCategories2.flatMap((item) => item.subSubCategories3 ?? []).filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index);

  // Infinite scroll for co-clients
  const [coClientsPage, setCoClientsPage] = useState(1);
  // Load co-clients only when product modal is open (avoid background fetch loops)
  const { data: coClientsData, isLoading: coClientsLoading } = useGetCoClientsQuery(
    { limit: 10, page: coClientsPage },
    { skip: !isModalOpen },
  );
  const [allCoClients, setAllCoClients] = useState<any[]>([]);

  // Accumulate co-clients
  useEffect(() => {
    if (coClientsData?.data) {
      setAllCoClients((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const newItems = coClientsData.data.filter((c) => !existingIds.has(c.id));
        return [...prev, ...newItems];
      });
    }
  }, [coClientsData]);

  // Load initial data when modal opens
  useEffect(() => {
    if (isModalOpen) {
      setRemovedPhotoIds([]);
      setCoClientsPage(1);
      setAllCoClients([]);
      if (coClientsData?.data) {
        setAllCoClients(coClientsData.data);
      }
    }
  }, [isModalOpen]);

  // Set selected values when editing
  useEffect(() => {
    if (isModalOpen && selectedProduct) {
      setSelectedCategoryId(selectedProduct.categoryId || '');
      setSelectedSubCategoryId(selectedProduct.subCategoryId || '');
      setSelectedSubSubCategory1Id(selectedProduct.subSubCategory1Id || '');
      setSelectedSubSubCategory2Id(selectedProduct.subSubCategory2Id || '');
      setSelectedSubSubCategory3Id(selectedProduct.subSubCategory3Id || '');
      setSelectedCategoryIds(selectedProduct.categoryId ? [selectedProduct.categoryId] : []);
      setSelectedSubCategoryIds(selectedProduct.subCategoryId ? [selectedProduct.subCategoryId] : []);
      setSelectedSubSubCategory1Ids(selectedProduct.subSubCategory1Id ? [selectedProduct.subSubCategory1Id] : []);
      setSelectedSubSubCategory2Ids(selectedProduct.subSubCategory2Id ? [selectedProduct.subSubCategory2Id] : []);
      setSelectedSubSubCategory3Ids(selectedProduct.subSubCategory3Id ? [selectedProduct.subSubCategory3Id] : []);
      setSelectedCoClientId(selectedProduct.coclientId || '');
      setIsDepot(selectedProduct.isDepot);
      setDepotPercentage(selectedProduct.depotPercentage || 0);
      setSurcharge((selectedProduct as any).surcharge || 0);
    } else if (isModalOpen && !selectedProduct) {
      setSelectedCategoryId('');
      setSelectedSubCategoryId('');
      setSelectedSubSubCategory1Id('');
      setSelectedSubSubCategory2Id('');
      setSelectedSubSubCategory3Id('');
      setSelectedCategoryIds([]);
      setSelectedSubCategoryIds([]);
      setSelectedSubSubCategory1Ids([]);
      setSelectedSubSubCategory2Ids([]);
      setSelectedSubSubCategory3Ids([]);
      setSelectedCoClientId('');
      setIsDepot(false);
      setDepotPercentage(0);
      setSurcharge(0);
    }
  }, [isModalOpen, selectedProduct]);
  const [updateProduct] = useUpdateProductMutation();
  const [createCategoryQuick] = useCreateCategoryMutation();
  const [createSubCategoryQuick] = useCreateSubCategoryMutation();
  const [createSubSub1Quick] = useCreateSubSubCategory1Mutation();
  const [deleteProduct] = useDeleteProductMutation();
  const { showToast } = useToast();
  const { confirm, dialog } = useConfirmDialog();

  const handleAdd = () => {
    setIsEditMode(false);
    setSelectedProduct(null);
    setPhotos([]);
    setExistingPhotos([]);
    setRemovedPhotoIds([]);
    setLoadingPhotos(false);
    setDepotPercentage(0);
    setSurcharge(0);
    setIsDepot(false);
    setSelectedCategoryId('');
    setSelectedSubCategoryId('');
    setSelectedSubSubCategory1Id('');
    setSelectedSubSubCategory2Id('');
    setSelectedSubSubCategory3Id('');
    setSelectedCategoryIds([]);
    setSelectedSubCategoryIds([]);
    setSelectedSubSubCategory1Ids([]);
    setSelectedSubSubCategory2Ids([]);
    setSelectedSubSubCategory3Ids([]);
    setSelectedCoClientId('');
    setPrefillName(null);
    setIsModalOpen(true);
  };

  useEffect(() => {
    const fromRequest = searchParams.get('fromRequest');
    if (!fromRequest) return;
    const token = localStorage.getItem('token');
    if (!token) return;

    const run = async () => {
      try {
        const res = await fetch(`${apiBaseUrl}/deposit-requests/${fromRequest}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error('Cannot load request');
        const req = await res.json();
        setIsEditMode(false);
        setSelectedProduct(null);
        setExistingPhotos([]);
        setDepotPercentage(0);
        setSurcharge(0);
        setIsDepot(true); // depot flow by default
        setSelectedCategoryId('');
        setSelectedCoClientId('');
        setPrefillName(String(req.fullName || ''));
        // Prefill photos: download blobs -> File[]
        const photoUrls: string[] = Array.isArray(req.photos) ? req.photos : [];
        const files: File[] = [];
        for (let i = 0; i < photoUrls.length; i++) {
          const p = photoUrls[i];
          const url = p.startsWith('http') ? p : `${apiBaseUrl}${p.startsWith('/') ? '' : '/'}${p}`;
          const b = await fetch(url);
          if (!b.ok) continue;
          const blob = await b.blob();
          const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
          files.push(new File([blob], `request-${fromRequest}-${i + 1}.${ext}`, { type: blob.type }));
        }
        setPhotos(files);
        setIsModalOpen(true);
      } catch {
        // ignore
      }
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, apiBaseUrl]);

  const handleView = (product: Product) => {
    setDetailId(product.id);
  };

  /** Product assistant → fills the real form (state first, then inputs once they have rendered). */
  const applyAi = (r: ProductAiResult) => {
    setIsDepot(r.isDepot);
    if (r.isDepot) {
      setDepotPercentage(r.commission ?? 25);
      setSelectedCoClientId(r.coClientId ?? '');
    }
    setSelectedCategoryId(r.categoryId ?? '');
    setSelectedCategoryIds(r.categoryId ? [r.categoryId] : []);
    setSelectedSubCategoryId(r.subCategoryId ?? '');
    setSelectedSubCategoryIds(r.subCategoryId ? [r.subCategoryId] : []);
    setSelectedSubSubCategory1Id(r.subSubCategory1Id ?? '');
    setSelectedSubSubCategory1Ids(r.subSubCategory1Id ? [r.subSubCategory1Id] : []);
    const fill = () => {
      const set = (name: string, value?: string | number) => {
        if (value === undefined || value === '') return;
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`).forEach((el) => setNativeValue(el, String(value)));
      };
      set('productName', r.productName);
      set('PrixVente', r.prixVente);
      if (!r.isDepot) set('PrixAchat', r.prixAchat);
      set('description', r.description);
    };
    // Price inputs depend on the dépôt/achat switch: wait for that render.
    requestAnimationFrame(() => requestAnimationFrame(fill));
    showToast('Fiche remplie par l’IA — vérifiez puis enregistrez', 'success');
  };

  const handleEdit = async (product: Product) => {
    setIsEditMode(true);
    setSelectedProduct(product);
    setIsDepot(product.isDepot);
    setDepotPercentage(product.depotPercentage || 0);
    setSurcharge((product as any).surcharge || 0);
    setSelectedCategoryId(product.categoryId || '');
    setSelectedSubCategoryId(product.subCategoryId || '');
    setSelectedSubSubCategory1Id(product.subSubCategory1Id || '');
    setSelectedSubSubCategory2Id(product.subSubCategory2Id || '');
    setSelectedSubSubCategory3Id(product.subSubCategory3Id || '');
    setSelectedCategoryIds(product.categoryId ? [product.categoryId] : []);
    setSelectedSubCategoryIds(product.subCategoryId ? [product.subCategoryId] : []);
    setSelectedSubSubCategory1Ids(product.subSubCategory1Id ? [product.subSubCategory1Id] : []);
    setSelectedSubSubCategory2Ids(product.subSubCategory2Id ? [product.subSubCategory2Id] : []);
    setSelectedSubSubCategory3Ids(product.subSubCategory3Id ? [product.subSubCategory3Id] : []);
    setSelectedCoClientId(product.coclientId || '');
    setPhotos([]);
    setExistingPhotos([]);
    setRemovedPhotoIds([]);
    setIsModalOpen(true);
    
    // Load existing photos for this product
    if (product.id) {
      setLoadingPhotos(true);
      try {
        const token = localStorage.getItem('token');
            const response = await fetch(`${apiBaseUrl}/product-photos/product/${product.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const photosData = await response.json();
          setExistingPhotos(photosData || []);
        }
      } catch (error) {
        console.error('Error loading photos:', error);
      } finally {
        setLoadingPhotos(false);
      }
    }
  };

  // /products?edit=<id> (from a déposant's suivi): open the editor for that product.
  const editParam = searchParams.get('edit');
  const { data: productToEdit } = useGetProductQuery(editParam ?? '', { skip: !editParam });
  useEffect(() => {
    if (!editParam || !productToEdit) return;
    void handleEdit(productToEdit as Product);
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, productToEdit]);

  const handleDelete = (id: string) => {
    confirm({
      title: 'Supprimer le produit',
      message: 'Êtes-vous sûr de vouloir supprimer ce produit ?',
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        try {
          await deleteProduct(id).unwrap();
          showToast('Produit supprimé', 'success');
        } catch (e) {
          showToast(apiErrorMessage(e, 'Suppression impossible'), 'error', 7000);
        }
      },
    });
  };

  const [compressing, setCompressing] = useState(0); // number of photos being compressed
  const addPhotos = async (files: File[]) => {
    const room = MAX_PHOTOS - existingPhotos.length - photos.length;
    if (room <= 0) {
      showToast(`Maximum ${MAX_PHOTOS} photos par produit`, 'warning');
      return;
    }
    if (files.length > room) showToast(`Seulement ${room} photo${room > 1 ? 's' : ''} ajoutée${room > 1 ? 's' : ''} (maximum ${MAX_PHOTOS})`, 'info');
    const batch = files.slice(0, room);
    setCompressing(batch.length);
    try {
      const { compressImagesForUpload } = await import('../lib/compressImage');
      const compressed = await compressImagesForUpload(batch);
      setPhotos((prev) => [...prev, ...compressed].slice(0, MAX_PHOTOS - existingPhotos.length));
    } finally {
      setCompressing(0);
    }
  };

  const removePhotoSlot = (key: string) => {
    if (key.startsWith('new-')) {
      const index = Number(key.slice(4));
      setPhotos((prev) => prev.filter((_, i) => i !== index));
      return;
    }
    setExistingPhotos((prev) => prev.filter((p) => p.id !== key));
    setRemovedPhotoIds((prev) => [...prev, key]);
  };
  const newPhotoUrls = useFileUrls(photos);
  const photoSlots: PhotoSlot[] = [
    ...existingPhotos.map((p) => ({ key: p.id as string, src: uploadUrl(p.photoDoc) })),
    ...newPhotoUrls.map((src, i) => ({ key: `new-${i}`, src, isNew: true })),
  ];

  const calculateEarnings = (prixVente: number, prixAchat: number, percentage: number) => {
    const profit = prixVente - prixAchat;
    const depotEarning = (profit * percentage) / 100;
    const coClientEarning = profit - depotEarning;
    return { depotEarning, coClientEarning, totalProfit: profit };
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    const formData = new FormData(e.currentTarget);
    
    const baseData: any = {
      productName: formData.get('productName') as string,
      description: (formData.get('description') as string) || undefined,
      instagramLink: (formData.get('instagramLink') as string) || undefined,
      facebookLink: (formData.get('facebookLink') as string) || undefined,
      tiktokLink: (formData.get('tiktokLink') as string) || undefined,
      PrixVente: Number(formData.get('PrixVente')),
      isDepot: isDepot,
      surcharge: surcharge || 0,
      categoryId: selectedCategoryId,
      categoryIds: selectedCategoryIds,
      subCategoryId: selectedSubCategoryId || undefined,
      subCategoryIds: selectedSubCategoryIds,
      subSubCategory1Id: selectedSubSubCategory1Id || undefined,
      subSubCategory1Ids: selectedSubSubCategory1Ids,
      subSubCategory2Id: selectedSubSubCategory2Id || undefined,
      subSubCategory2Ids: selectedSubSubCategory2Ids,
      subSubCategory3Id: selectedSubSubCategory3Id || undefined,
      subSubCategory3Ids: selectedSubSubCategory3Ids,
      coclientId: selectedCoClientId || undefined,
    };
    // One "Statut" select: En vente / Vendu / Payé / Retiré (Payé = vendu + déposant payé).
    const stage = (formData.get('stage') as string) || 'EN_VENTE';
    baseData.status = stage === 'PAYE' ? 'VENDU' : stage;
    if (stage === 'PAYE') baseData.payoutStatus = 'PAYE';
    else if (stage === 'VENDU' && isDepot) baseData.payoutStatus = 'A_PERCEVOIR';

    if (isDepot) {
      baseData.depotPercentage = depotPercentage;
    } else {
      baseData.PrixAchat = Number(formData.get('PrixAchat'));
    }

    try {
      let productId: string;
      if (isEditMode && selectedProduct) {
        await updateProduct({ id: selectedProduct.id, data: baseData as UpdateProductDto }).unwrap();
        productId = selectedProduct.id;
        showToast('Produit modifié avec succès', 'success');
      } else {
        const token = localStorage.getItem('token');
        const createFormData = new FormData();
        createFormData.append('productName', String(baseData.productName));
        if (baseData.description) createFormData.append('description', String(baseData.description));
        if (baseData.instagramLink) createFormData.append('instagramLink', String(baseData.instagramLink));
        if (baseData.facebookLink) createFormData.append('facebookLink', String(baseData.facebookLink));
        if (baseData.tiktokLink) createFormData.append('tiktokLink', String(baseData.tiktokLink));
        createFormData.append('PrixVente', String(baseData.PrixVente));
        if (baseData.status) createFormData.append('status', String(baseData.status));
        if (baseData.PrixAchat !== undefined) createFormData.append('PrixAchat', String(baseData.PrixAchat));
        createFormData.append('isDepot', String(baseData.isDepot));
        if (baseData.depotPercentage !== undefined) createFormData.append('depotPercentage', String(baseData.depotPercentage));
        createFormData.append('surcharge', String(baseData.surcharge || 0));
        if (baseData.coclientId) createFormData.append('coclientId', String(baseData.coclientId));
        createFormData.append('categoryId', String(baseData.categoryId));
        if (baseData.subCategoryId) createFormData.append('subCategoryId', String(baseData.subCategoryId));
        if (baseData.subSubCategory1Id) createFormData.append('subSubCategory1Id', String(baseData.subSubCategory1Id));
        if (baseData.subSubCategory2Id) createFormData.append('subSubCategory2Id', String(baseData.subSubCategory2Id));
        if (baseData.subSubCategory3Id) createFormData.append('subSubCategory3Id', String(baseData.subSubCategory3Id));
        createFormData.append('categoryIds', JSON.stringify(baseData.categoryIds));
        createFormData.append('subCategoryIds', JSON.stringify(baseData.subCategoryIds));
        createFormData.append('subSubCategory1Ids', JSON.stringify(baseData.subSubCategory1Ids));
        createFormData.append('subSubCategory2Ids', JSON.stringify(baseData.subSubCategory2Ids));
        createFormData.append('subSubCategory3Ids', JSON.stringify(baseData.subSubCategory3Ids));
        photos
          .filter((photo): photo is File => photo instanceof File)
          .forEach((file) => createFormData.append('photos', file));
        const createResponse = await sendWithProgress(`${apiBaseUrl}/products/with-photos`, createFormData, token, photos.length ? setUploadProgress : undefined);
        if (!createResponse.ok) throw { data: createResponse.body };
        const result = createResponse.body as { id: string };
        productId = result.id;
        showToast('Produit créé avec succès', 'success');
      }

      // Photos removed in the form are deleted first (frees room for the new ones, max 4).
      if (isEditMode && removedPhotoIds.length) {
        const token = localStorage.getItem('token');
        await Promise.all(
          removedPhotoIds.map((photoId) =>
            fetch(`${apiBaseUrl}/product-photos/${photoId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
          ),
        );
      }

      // Upload photos as files to server/uploads
      if (isEditMode && photos.length > 0 && productId) {
        const token = localStorage.getItem('token');
        const files = photos.filter((photo): photo is File => photo instanceof File);
        const uploadFormData = new FormData();
        files.forEach((file) => uploadFormData.append('files', file));
        uploadFormData.append('productId', productId);

        const response = await sendWithProgress(`${apiBaseUrl}/product-photos/upload-multiple`, uploadFormData, token, setUploadProgress);
        if (!response.ok) throw { data: response.body ?? { message: "Les photos n'ont pas pu être envoyées." } };
        showToast('Photos téléchargées avec succès', 'success');
      }

      setIsModalOpen(false);
      setSelectedProduct(null);
      setPhotos([]);
      setExistingPhotos([]);
      setRemovedPhotoIds([]);
      setSurcharge(0);
      setDepotPercentage(0);
      setIsDepot(false);
      setPage(1);
    } catch (error) {
      showToast(apiErrorMessage(error, 'Erreur lors de l\'opération'), 'error', 6000);
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleExportCsv = () => {
    const token = localStorage.getItem('token');
    const baseUrl = apiBaseUrl;
    fetch(`${baseUrl}/products/export/csv`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'products.csv';
        a.click();
        showToast('Export CSV réussi', 'success');
      })
      .catch(() => showToast('Erreur lors de l\'export CSV', 'error'));
  };

  const handleExportPdf = () => {
    const token = localStorage.getItem('token');
    const baseUrl = apiBaseUrl;
    fetch(`${baseUrl}/products/export/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'products.pdf';
        a.click();
        showToast('Export PDF réussi', 'success');
      })
      .catch(() => showToast('Erreur lors de l\'export PDF', 'error'));
  };




  const columns: Column<Product & { isSold?: boolean; photos?: any[] }>[] = [
    {
      header: 'Photo',
      accessor: (row) => {
        const firstPhoto = (row as any).photos?.[0]?.photoDoc;
        if (firstPhoto) {
          const baseUrl = apiBaseUrl;
          const photoUrl = firstPhoto.startsWith('http')
            ? firstPhoto
            : `${baseUrl}${firstPhoto.startsWith('/') ? '' : '/'}${firstPhoto}`;
          return (
            <div className="h-12 w-12 overflow-hidden rounded-lg bg-gray-100 border border-gray-200">
              <img
                src={photoUrl}
                alt={row.productName}
                className="h-full w-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
          );
        }
        return (
          <div className="h-12 w-12 bg-gray-200 flex items-center justify-center rounded-lg">
            <Package className="w-12 h-12 text-gray-400" />
          </div>
        );
      },
    },
    {
      header: 'Réf.',
      accessor: (row) => (
        <div className="min-w-[84px]">
          <span className="font-extrabold tabular-nums text-bd-ink">{row.ref || '—'}</span>
          {row.depositRequest?.contractNumber ? (
            <Link to={`/depots/${row.depositRequest.id}`} className="block text-[11px] font-bold text-bd-violet-strong hover:underline">
              {row.depositRequest.contractNumber}
            </Link>
          ) : null}
        </div>
      ),
    },
    { header: 'Nom du produit', accessor: 'productName' },
    { header: 'Prix de vente', accessor: 'PrixVente', render: (value) => <span className="tabular-nums">{formatTnd(toMillimes(Number(value)))}</span> },
    {
      header: 'Prix d\'achat',
      accessor: (row) => {
        if (row.isDepot) {
          return '-';
        }
        return `${row.PrixAchat || 0} TND`;
      },
    },
    {
      header: 'Dépôt',
      accessor: (row) => {
        if (!row.isDepot) return '-';
        const split =
          row.shopAmountMillimes != null && row.depositorAmountMillimes != null
            ? { shopMillimes: row.shopAmountMillimes, depositorMillimes: row.depositorAmountMillimes }
            : splitCommission(toMillimes(row.PrixVente), row.depotPercentage ?? 0);
        return (
          <div className="text-xs font-bold leading-5 tabular-nums">
            <span className="text-bd-pink-strong">Marge {formatTnd(split.shopMillimes)}</span>
            <span className="text-bd-muted"> ({row.depotPercentage ?? 0}%)</span>
            <br />
            <span className="text-bd-success">Déposant {formatTnd(split.depositorMillimes)}</span>
          </div>
        );
      },
    },
    {
      header: 'Statut',
      accessor: (row) => (
        <ProductStatusControl
          productId={row.id}
          status={row.status ?? (row.isDispo === false ? 'VENDU' : 'EN_VENTE')}
          payoutStatus={row.payoutStatus}
          isDepot={row.isDepot}
        />
      ),
    },
    {
      header: 'Catégorie',
      accessor: (row) => row.category?.categoryName || '-',
    },
  ];

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, isDepotFilter, statusFilter, contractFilter, limit]);

  const formPrixVente = useMemo(() => {
    if (!isModalOpen) return '0';
    return (document.querySelector('input[name="PrixVente"]') as HTMLInputElement)?.value || '0';
  }, [isModalOpen]);
  const formPrixAchat = useMemo(() => {
    if (!isModalOpen) return '0';
    return (document.querySelector('input[name="PrixAchat"]') as HTMLInputElement)?.value || '0';
  }, [isModalOpen]);
  const earnings = calculateEarnings(
    Number(formPrixVente) || 0,
    Number(formPrixAchat) || 0,
    depotPercentage
  );
  const previewPhoto =
    viewProduct?.photos?.[0]?.photoDoc
      ? viewProduct.photos[0].photoDoc.startsWith('http')
        ? viewProduct.photos[0].photoDoc
        : `${apiBaseUrl}${viewProduct.photos[0].photoDoc.startsWith('/') ? '' : '/'}${viewProduct.photos[0].photoDoc}`
      : '';
  const previewOutOfStock = viewProduct ? viewProduct.isDispo === false : false;

  return (
    <div>
      <ProductsList
        initialSearch={search}
        contractId={contractFilter || undefined}
        onClearContract={() => {
          const next = new URLSearchParams(searchParams);
          next.delete('contrat');
          setSearchParams(next);
        }}
        onAdd={handleAdd}
        onOpen={(p) => handleView(p)}
      />

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedProduct(null);
          setPhotos([]);
        }}
        title={isEditMode ? 'Modifier le produit' : 'Ajouter un produit'}
        size="xl"
        assistant={<ProductAssistant onApply={applyAi} />}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <PhotoSlots
            slots={photoSlots}
            onAdd={(files) => void addPhotos(files)}
            onRemove={removePhotoSlot}
            busy={compressing > 0}
            pending={compressing}
            loading={loadingPhotos}
            uploadProgress={uploadProgress}
          />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nom du produit</label>
            <input
              type="text"
              name="productName"
              defaultValue={selectedProduct?.productName || prefillName || ''}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <span className="block text-sm font-medium text-gray-700 mb-1">Référence</span>
              <p className="w-full rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-2 text-sm font-semibold tabular-nums text-gray-700">
                {selectedProduct?.ref || 'Générée automatiquement (unique)'}
              </p>
              {selectedProduct?.depositRequest?.contractNumber ? (
                <p className="mt-1 text-xs text-gray-500">Contrat {selectedProduct.depositRequest.contractNumber}</p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="product-stage" className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
              <select
                id="product-stage"
                name="stage"
                key={`${selectedProduct?.id ?? 'new'}-${isDepot}`}
                defaultValue={
                  selectedProduct?.status === 'VENDU' && selectedProduct?.payoutStatus === 'PAYE' && isDepot
                    ? 'PAYE'
                    : selectedProduct?.status || 'EN_VENTE'
                }
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              >
                <option value="EN_VENTE">En vente</option>
                <option value="VENDU">{isDepot ? 'Vendu — paiement à remettre' : 'Vendu'}</option>
                {isDepot ? <option value="PAYE">Payé — déposant payé</option> : null}
                <option value="RETIRE">Retiré</option>
              </select>
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label htmlFor="product-description" className="block text-sm font-medium text-gray-700">
                Description
              </label>
              <RefineDescriptionButton
                target={descriptionRef}
                productName={() => (document.querySelector<HTMLInputElement>('form input[name="productName"]')?.value)}
                category={categoryHierarchy.find((c) => c.id === selectedCategoryId)?.categoryName}
              />
            </div>
            <textarea
              id="product-description"
              ref={descriptionRef}
              name="description"
              defaultValue={selectedProduct?.description}
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Instagram (optionnel)</label>
              <input
                type="url"
                name="instagramLink"
                defaultValue={(selectedProduct as any)?.instagramLink || ''}
                placeholder="https://instagram.com/reel/..."
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Facebook (optionnel)</label>
              <input
                type="url"
                name="facebookLink"
                defaultValue={(selectedProduct as any)?.facebookLink || ''}
                placeholder="https://facebook.com/..."
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">TikTok (optionnel)</label>
              <input
                type="url"
                name="tiktokLink"
                defaultValue={(selectedProduct as any)?.tiktokLink || ''}
                placeholder="https://tiktok.com/..."
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-sm font-medium text-gray-700">Catégorie</label>
                <QuickCreate
                  label="Catégorie"
                  onCreate={async (name) => {
                    const c = await createCategoryQuick({ data: { categoryName: name } } as never).unwrap();
                    setSelectedCategoryIds((ids) => [...ids, c.id]);
                    setSelectedCategoryId((cur) => cur || c.id);
                    return c;
                  }}
                />
              </div>
              <InfiniteSelect
                items={allCategories}
                getOptionLabel={(cat) => cat.categoryName}
                getOptionValue={(cat) => cat.id}
                multiple
                value={selectedCategoryIds}
                onChange={(value) => {
                  const values = value as string[];
                  setSelectedCategoryIds(values);
                  setSelectedCategoryId(values[0] || '');
                  setSelectedSubCategoryIds([]);
                  setSelectedSubCategoryId('');
                  setSelectedSubSubCategory1Id('');
                  setSelectedSubSubCategory2Id('');
                  setSelectedSubSubCategory3Id('');
                }}
                isLoading={categoriesLoading}
                placeholder="Sélectionner une catégorie..."
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-sm font-medium text-gray-700">Sous-catégorie</label>
              <QuickCreate
                label="Sous-catégorie"
                disabled={!selectedCategoryId}
                disabledHint="Choisissez d'abord une catégorie"
                onCreate={async (title) => {
                  const sc = await createSubCategoryQuick({ title, categoryId: selectedCategoryId }).unwrap();
                  setSelectedSubCategoryIds((ids) => [...ids, sc.id]);
                  setSelectedSubCategoryId((cur) => cur || sc.id);
                  return sc;
                }}
              />
            </div>
            <InfiniteSelect
              items={allSubCategories}
              getOptionLabel={(s) => s.title}
              getOptionValue={(s) => s.id}
              multiple
              value={selectedSubCategoryIds}
              onChange={(value) => {
                const values = value as string[];
                setSelectedSubCategoryIds(values);
                setSelectedSubCategoryId(values[0] || '');
                setSelectedSubSubCategory1Id('');
                setSelectedSubSubCategory2Id('');
                setSelectedSubSubCategory3Id('');
              }}
              isLoading={categoriesLoading}
              placeholder={selectedCategoryId ? 'Sous-catégorie (optionnel)...' : 'Choisissez d\'abord une catégorie'}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-sm font-medium text-gray-700">Sous-sous-catégorie</label>
                <QuickCreate
                  label="Sous-sous-catégorie"
                  disabled={!selectedSubCategoryId}
                  disabledHint="Choisissez d'abord une sous-catégorie"
                  onCreate={async (title) => {
                    const ss = await createSubSub1Quick({ title, subCategoryId: selectedSubCategoryId }).unwrap();
                    setSelectedSubSubCategory1Ids((ids) => [...ids, ss.id]);
                    setSelectedSubSubCategory1Id((cur) => cur || ss.id);
                    return ss;
                  }}
                />
              </div>
              <InfiniteSelect
                items={allSubSubCategories1}
                getOptionLabel={(item) => item.title}
                getOptionValue={(item) => item.id}
                multiple
                value={selectedSubSubCategory1Ids}
                onChange={(value) => {
                  const values = value as string[];
                  setSelectedSubSubCategory1Ids(values);
                  setSelectedSubSubCategory1Id(values[0] || '');
                  setSelectedSubSubCategory2Id('');
                  setSelectedSubSubCategory3Id('');
                }}
                isLoading={categoriesLoading}
                disabled={!selectedSubCategoryId}
                placeholder={selectedSubCategoryId ? 'Choisir (optionnel)...' : 'Choisissez une sous-catégorie'}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sous-sous-catégorie niveau 2</label>
              <InfiniteSelect
                items={allSubSubCategories2}
                getOptionLabel={(item) => item.title}
                getOptionValue={(item) => item.id}
                multiple
                value={selectedSubSubCategory2Ids}
                onChange={(value) => {
                  const values = value as string[];
                  setSelectedSubSubCategory2Ids(values);
                  setSelectedSubSubCategory2Id(values[0] || '');
                  setSelectedSubSubCategory3Id('');
                }}
                isLoading={categoriesLoading}
                disabled={!selectedSubSubCategory1Id}
                placeholder={selectedSubSubCategory1Id ? 'Choisir (optionnel)...' : 'Choisissez le niveau 1'}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sous-sous-catégorie niveau 3</label>
              <InfiniteSelect
                items={allSubSubCategories3}
                getOptionLabel={(item) => item.title}
                getOptionValue={(item) => item.id}
                multiple
                value={selectedSubSubCategory3Ids}
                onChange={(value) => {
                  const values = value as string[];
                  setSelectedSubSubCategory3Ids(values);
                  setSelectedSubSubCategory3Id(values[0] || '');
                }}
                isLoading={categoriesLoading}
                disabled={!selectedSubSubCategory2Id}
                placeholder={selectedSubSubCategory2Id ? 'Choisir (optionnel)...' : 'Choisissez le niveau 2'}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Déposant</label>
            <InfiniteSelect
              items={allCoClients}
              getOptionLabel={(coClient) => `${coClient.firstName} ${coClient.lastName}`}
              getOptionValue={(coClient) => coClient.id}
              value={selectedCoClientId}
              onChange={(value) => setSelectedCoClientId(value as string || '')}
              onLoadMore={() => {
                if (coClientsData?.meta && coClientsPage < coClientsData.meta.totalPages) {
                  setCoClientsPage((prev) => prev + 1);
                }
              }}
              hasMore={coClientsData?.meta ? coClientsPage < coClientsData.meta.totalPages : false}
              isLoading={coClientsLoading}
              placeholder="Sélectionner un co-client..."
            />
          </div>

          {/* Toggle for Depot Mode */}
          <div>
            <label className="flex items-center gap-3 cursor-pointer">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={isDepot}
                  onChange={(e) => {
                    setIsDepot(e.target.checked);
                    if (e.target.checked && !depotPercentage) setDepotPercentage(DEFAULT_COMMISSION);
                  }}
                  className="sr-only"
                />
                <div
                  className={`w-14 h-7 rounded-full transition-colors ${
                    isDepot ? 'bg-primary-600' : 'bg-gray-300'
                  }`}
                >
                  <div
                    className={`w-6 h-6 bg-white rounded-full shadow-md transform transition-transform ${
                      isDepot ? 'translate-x-7' : 'translate-x-1'
                    } mt-0.5`}
                  />
                </div>
              </div>
              <span className="text-sm font-medium text-gray-700">Mode Dépôt</span>
            </label>
          </div>

          {/* Price Fields - BELOW Photos */}
          {isDepot ? (
            // Depot Mode: Prix de vente + Percentage + Surcharge
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Prix de vente (TND)</label>
                <input
                  type="number"
                  step="0.001"
                  name="PrixVente"
                  defaultValue={selectedProduct?.PrixVente}
                  required
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
              <div>
                <span className="block text-sm font-medium text-gray-700 mb-1">Commission dépôt</span>
                <div className="bd-ui flex flex-wrap gap-1.5" role="radiogroup" aria-label="Commission dépôt">
                  {COMMISSION_VALUES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={depotPercentage === c}
                      onClick={() => setDepotPercentage(c)}
                      className={`min-h-[40px] rounded-full px-3.5 text-sm font-extrabold transition ${depotPercentage === c ? 'bg-grad-pink-strong text-white shadow-glow-pink' : 'border border-bd-line/15 bg-bd-surface text-bd-ink'}`}
                    >
                      {c} %
                    </button>
                  ))}
                </div>
                {depotPercentage && !COMMISSION_VALUES.includes(depotPercentage as (typeof COMMISSION_VALUES)[number]) ? (
                  <p className="mt-1 text-xs font-bold text-amber-700">Ancienne valeur {depotPercentage} % — choisissez une valeur autorisée pour la modifier.</p>
                ) : null}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Surcharge (TND)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={surcharge}
                  onChange={(e) => setSurcharge(Number(e.target.value))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
            </div>
          ) : (
            // Normal Mode: Prix de vente + Prix d'achat + Surcharge
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prix de vente (TND)</label>
                  <input
                    type="number"
                    step="0.001"
                    name="PrixVente"
                    defaultValue={selectedProduct?.PrixVente}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prix d'achat (TND)</label>
                  <input
                    type="number"
                    step="0.01"
                    name="PrixAchat"
                    defaultValue={selectedProduct?.PrixAchat}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Surcharge (TND)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={surcharge}
                  onChange={(e) => setSurcharge(Number(e.target.value))}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
            </div>
          )}

          {/* Hidden inputs for form submission */}
          <input type="hidden" name="categoryId" value={selectedCategoryId} />
          <input type="hidden" name="coclientId" value={selectedCoClientId} />

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => {
                // Clean up object URLs if any
                photos.forEach((photo) => {
                  if (photo instanceof File) {
                    URL.revokeObjectURL(URL.createObjectURL(photo));
                  }
                });
                setIsModalOpen(false);
                setSelectedProduct(null);
                setPhotos([]);
                setExistingPhotos([]);
                setSurcharge(0);
                setDepotPercentage(0);
                setIsDepot(false);
                setSelectedCategoryId('');
                setSelectedCoClientId('');
              }}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              aria-label={isEditMode ? 'Enregistrer' : 'Créer'}
              title={isEditMode ? 'Enregistrer' : 'Créer'}
              className="inline-flex min-w-24 items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-white transition-colors hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : isEditMode ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </Modal>

      {detailId ? (
        <ProductDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(p) => {
            setDetailId(null);
            void handleEdit(p);
          }}
          onDelete={(pid) => {
            setDetailId(null);
            handleDelete(pid);
          }}
        />
      ) : null}

      {/* View Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => {
          setViewModalOpen(false);
          setViewProduct(null);
        }}
        title="Aperçu du produit"
        size="xl"
      >
        {viewProduct && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-lg font-bold text-gray-900">{viewProduct.productName}</div>
                <div className="text-sm text-gray-500">
                  {viewProduct.category?.categoryName || 'Sans catégorie'} • {viewProduct.PrixVente.toFixed(2)} TND
                </div>
              </div>
              <div className="inline-flex rounded-xl bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => setPreviewMode('web')}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    previewMode === 'web' ? 'bg-white text-violet-700 shadow-sm' : 'text-gray-600'
                  }`}
                >
                  <Monitor className="h-4 w-4" />
                  Web
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    previewMode === 'mobile' ? 'bg-white text-violet-700 shadow-sm' : 'text-gray-600'
                  }`}
                >
                  <Smartphone className="h-4 w-4" />
                  Mobile
                </button>
              </div>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-violet-100 via-fuchsia-50 to-violet-200 p-4">
              {previewMode === 'web' ? (
                <div className="mx-auto max-w-[430px] rounded-[34px] border border-white/70 bg-white p-3 shadow-[0_24px_60px_-36px_rgba(0,0,0,0.45)]">
                  <div className="relative h-[320px] overflow-hidden rounded-[28px] bg-[radial-gradient(ellipse_at_50%_35%,rgb(237,233,254)_0%,rgb(196,181,253)_42%,rgb(109,40,217)_94%)]">
                    {previewPhoto ? (
                      <img src={previewPhoto} alt={viewProduct.productName} className="h-full w-full object-cover object-center" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm font-semibold text-white/80">Pas d'image</div>
                    )}
                    <div className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-[#7c3aed]/35 text-white shadow backdrop-blur-md">
                      <Heart className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="-mt-10 rounded-[28px] bg-white px-5 pb-4 pt-3">
                    <div className="min-h-[3rem] text-[18px] font-black leading-tight text-slate-900">{viewProduct.productName}</div>
                    <div className="mt-2 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">Prix</div>
                        <div className="whitespace-nowrap text-[2rem] font-black leading-none text-slate-900">
                          {viewProduct.PrixVente.toFixed(2)} <span className="text-sm font-bold text-slate-500">TND</span>
                        </div>
                      </div>
                      <div className="flex w-[160px] shrink-0 flex-col items-end gap-2">
                        <div className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-white shadow-md ${
                          previewOutOfStock ? 'bg-slate-400' : 'bg-[#7b2cff]'
                        }`}>
                          <ShoppingCart className="h-4 w-4" />
                          {previewOutOfStock ? 'Indisponible' : 'Ajouter au panier'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mx-auto flex h-[448px] w-[280px] flex-col overflow-hidden rounded-[38px] border border-white/70 bg-white shadow-[0_24px_60px_-36px_rgba(0,0,0,0.55)]">
                  <div className="relative h-[314px] overflow-hidden rounded-t-[38px] bg-[radial-gradient(ellipse_at_50%_35%,rgb(237,233,254)_0%,rgb(196,181,253)_42%,rgb(109,40,217)_94%)]">
                    {previewPhoto ? (
                      <img src={previewPhoto} alt={viewProduct.productName} className="h-full w-full object-cover object-center" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm font-semibold text-white/80">Pas d'image</div>
                    )}
                    <div className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/35 bg-[#7c3aed]/35 text-white shadow backdrop-blur-md">
                      <Heart className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="-mt-10 flex min-h-0 flex-1 flex-col rounded-t-[28px] bg-white px-4 pb-3 pt-2.5">
                    <div className="min-h-[2.875rem] text-[13px] font-black leading-snug text-slate-900">{viewProduct.productName}</div>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Prix</div>
                        <div className="whitespace-nowrap text-lg font-black text-slate-900">
                          {viewProduct.PrixVente.toFixed(2)} <span className="text-xs font-bold text-slate-500">TND</span>
                        </div>
                      </div>
                      <div className="flex w-[138px] shrink-0 flex-col items-end gap-1.5">
                        <div className={`inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl px-2 py-2 text-[8.5px] font-black text-white shadow-md ${
                          previewOutOfStock ? 'bg-slate-400' : 'bg-[#7b2cff]'
                        }`}>
                          <ShoppingCart className="h-4 w-4" />
                          {previewOutOfStock ? 'Indisponible' : 'Ajouter au panier'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <div className="text-xs font-bold uppercase tracking-wide text-gray-500">Stock</div>
              </div>
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <div className="text-xs font-bold uppercase tracking-wide text-gray-500">Statut</div>
                <div className="mt-1 text-sm font-semibold text-gray-900">{previewOutOfStock ? 'Rupture' : 'Disponible'}</div>
              </div>
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <div className="text-xs font-bold uppercase tracking-wide text-gray-500">Dépôt</div>
                <div className="mt-1 text-sm font-semibold text-gray-900">{viewProduct.isDepot ? 'Oui' : 'Non'}</div>
              </div>
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <div className="text-xs font-bold uppercase tracking-wide text-gray-500">Co-client</div>
                <div className="mt-1 text-sm font-semibold text-gray-900">
                  {viewProduct.coClient ? `${viewProduct.coClient.firstName} ${viewProduct.coClient.lastName}` : '-'}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
      {dialog}
    </div>
  );
};

export default ProductsPage;

/** multipart POST with upload progress (fetch has none). Resolves with the parsed JSON body. */
function sendWithProgress(url: string, body: FormData, token: string | null, onProgress?: (pct: number) => void) {
  return new Promise<{ ok: boolean; body: unknown }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    if (onProgress) {
      onProgress(0);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
      };
    }
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      if (onProgress && xhr.status < 300) onProgress(100);
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, body: parsed });
    };
    xhr.onerror = () => reject({ data: { message: "Connexion perdue pendant l'envoi des photos." } });
    xhr.send(body);
  });
}
