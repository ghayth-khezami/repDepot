import { baseApi } from './baseApi';

export interface StatsQueryParams {
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  period?: 'month' | 'year' | 'all';
  limit?: number;
  /** Map points page (1-based). */
  page?: number;
  /** Order map: in-shop sales only / every order except them. */
  surPlace?: 'only' | 'exclude';
  /** Calendar year for monthly charts. */
  year?: number;
}

export interface KPIs {
  totalProducts: number;
  totalCommands: number;
  totalClients: number;
  totalCoClients: number;
  totalRevenue: number;
  totalPurchaseCost: number;
  totalProfit: number;
  deliveredCommands: number;
  profitCommands: number;
  avgOrderValue: number;
}

export interface ProductByCategory {
  categoryId: string;
  categoryName: string;
  count: number;
}

export interface CommandByStatus {
  status: string;
  count: number;
}

export interface MonthlyData {
  month: string;
  revenue?: number;
  profit?: number;
  cost?: number;
}

export interface TopProduct {
  rank?: number;
  productId: string;
  productName: string;
  categoryName: string;
  count: number;
  totalValue?: number;
  PrixVente?: number;
  photo?: string | null;
}

export interface TotalSurcharge {
  totalSurcharge: number;
}

export interface RevenueBreakdown {
  totalRevenue: number;
  buyingRevenue: number;
  /** Commission dépôt + ventes des produits achat. */
  depotRevenue: number;
  commission?: number;
  achatSales?: number;
}

export interface MapPage<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    /** Order map only: in-shop sales in the period (shown as one shop pin). */
    surPlaceTotal?: number;
    shop?: { lat: number; lng: number };
  };
}

export interface MonthlySoldProducts {
  month: string;
  count: number;
}

export interface DepotVsBuying {
  depot: number;
  buying: number;
  total: number;
}

export interface CommandLocation {
  id: string;
  address: string;
  revenue: number;
  date: string;
  client: string;
  status?: string;
  /** Not delivered yet → pulses on the map. */
  pending?: boolean;
  /** In-shop sale ("Achat sur place"). */
  surPlace?: boolean;
  /** Exact position when known (in-shop sales = the shop). */
  lat?: number;
  lng?: number;
  itemsCount?: number;
  /** First article names of the order. */
  products?: string[];
}

export interface DepotKpis {
  onSaleCount: number;
  onSaleValue: number;
  toPayCount: number;
  toPayAmount: number;
  soldCount: number;
  commissionAmount: number;
  sellThroughRate: number;
  depositedInPeriod: number;
  contracts: number;
  newDeposants: number;
}

export interface DepotLocation {
  id: string;
  contractNumber: string | null;
  date: string;
  value: number;
  items: number;
  deposantId: string;
  deposant: string;
  number: number;
  address: string;
  lat: number | null;
  lng: number | null;
  gender: 'F' | 'M' | null;
  expiresAt?: string;
  /** Contract ends within 14 days with articles still on sale → red. */
  ending?: boolean;
  /** Sold articles not paid to the déposant yet → yellow. */
  unpaid?: boolean;
}

export const statsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDepotKpis: builder.query<DepotKpis, StatsQueryParams>({
      query: (params) => ({ url: '/stats/depot-kpis', params }),
      providesTags: ['Product', 'CoClient', 'DepositRequest'],
    }),
    getDepotLocations: builder.query<MapPage<DepotLocation>, StatsQueryParams>({
      query: (params) => ({ url: '/stats/depot-locations', params }),
      providesTags: ['CoClient', 'DepositRequest'],
    }),
    getKPIs: builder.query<KPIs, StatsQueryParams>({
      query: (params) => ({
        url: '/stats/kpis',
        params,
      }),
      providesTags: ['Command', 'Product', 'Client', 'CoClient'],
    }),
    getProductsByCategory: builder.query<ProductByCategory[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/products-by-category',
        params,
      }),
      providesTags: ['Product'],
    }),
    getCommandsByStatus: builder.query<CommandByStatus[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/commands-by-status',
        params,
      }),
      providesTags: ['Command'],
    }),
    getMonthlyRevenue: builder.query<MonthlyData[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/monthly-revenue',
        params,
      }),
      providesTags: ['Command'],
    }),
    getMonthlyProfit: builder.query<MonthlyData[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/monthly-profit',
        params,
      }),
      providesTags: ['Command'],
    }),
    getTopProducts: builder.query<TopProduct[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/top-products',
        params: { ...params, limit: params.limit || 10 },
      }),
      providesTags: ['Command', 'Product'],
    }),
    getRevenueBreakdown: builder.query<RevenueBreakdown, StatsQueryParams>({
      query: (params) => ({
        url: '/stats/revenue-breakdown',
        params,
      }),
      providesTags: ['Command'],
    }),
    getMonthlySoldProducts: builder.query<MonthlySoldProducts[], StatsQueryParams>({
      query: (params) => ({
        url: '/stats/monthly-sold-products',
        params,
      }),
      providesTags: ['Command'],
    }),
    getDepotVsBuying: builder.query<DepotVsBuying, StatsQueryParams>({
      query: (params) => ({
        url: '/stats/depot-vs-buying',
        params,
      }),
      providesTags: ['Product'],
    }),
    getCommandLocations: builder.query<MapPage<CommandLocation>, StatsQueryParams>({
      query: (params) => ({
        url: '/stats/command-locations',
        params,
      }),
      providesTags: ['Command'],
    }),
    getTotalSurcharge: builder.query<TotalSurcharge, StatsQueryParams>({
      query: (params) => ({
        url: '/stats/total-surcharge',
        params,
      }),
      providesTags: ['Product'],
    }),
  }),
});

export const {
  useGetDepotKpisQuery,
  useGetDepotLocationsQuery,
  useGetKPIsQuery,
  useGetProductsByCategoryQuery,
  useGetCommandsByStatusQuery,
  useGetMonthlyRevenueQuery,
  useGetMonthlyProfitQuery,
  useGetTopProductsQuery,
  useGetRevenueBreakdownQuery,
  useGetMonthlySoldProductsQuery,
  useGetDepotVsBuyingQuery,
  useGetCommandLocationsQuery,
  useLazyGetCommandLocationsQuery,
  useLazyGetDepotLocationsQuery,
  useGetTotalSurchargeQuery,
} = statsApi;
