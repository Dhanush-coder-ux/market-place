import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, SHOP_ID } from "@/services/endpoints";
import { StockMovementsTable } from "@/components/common/HistoryTables";

interface StockMovementTabProps {
  inventoryId: string;
  product?: any;
  onViewDetails?: (id: string) => void;
}

const StockMovementTab = ({ inventoryId, product }: StockMovementTabProps) => {
  const { getData } = useApi();
  const navigate = useNavigate();
  const [movements, setMovements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!inventoryId) return;
    setLoading(true);

    getData(`${ENDPOINTS.S_ADJUSTMENTS}/by/product/${SHOP_ID}/${inventoryId}`)
      .then(async (res) => {
        const rawData = res?.data || res?.datas || (Array.isArray(res) ? res : []);

        // Extract unique supplier IDs for purchase movements
        const sids = new Set<string>();
        rawData.forEach((a: any) => {
          const mType = a.movement_type || "";
          if (mType.includes("PO_")) {
            const sid = a.supplier_id || a.datas?.supplier_id || a.reference_id;
            if (sid) sids.add(sid);
          }
        });

        const supplierNames: Record<string, string> = {};
        if (sids.size > 0) {
          try {
            const supRes = await getData(`${ENDPOINTS.SUPPLIERS}/by/shop/${SHOP_ID}?limit=100`);
            const suppliers = supRes?.data || [];
            suppliers.forEach((sup: any) => {
              if (sids.has(sup.id)) supplierNames[sup.id] = sup.name || sup.business_name;
            });
          } catch (e) {
            // ignore error
          }
        }

        const rows: any[] = [];
        const batchNameMap: Record<string, string> = {};

        // Build batchNameMap from the actual product definition
        if (product) {
          if (Array.isArray(product.batches)) {
            product.batches.forEach((b: any) => {
              if (b.id && b.name) batchNameMap[b.id] = b.name;
            });
          }
          if (Array.isArray(product.variants)) {
            product.variants.forEach((v: any) => {
              if (Array.isArray(v.batches)) {
                v.batches.forEach((b: any) => {
                  if (b.id && b.name) batchNameMap[b.id] = b.name;
                });
              }
            });
          }
        }

        // Also build from rawData as a fallback
        rawData.forEach((a: any) => {
          const products = Array.isArray(a.products) ? a.products : [];
          products.forEach((prod: any) => {
            if (prod.batches) {
              prod.batches.forEach((b: any) => {
                if (b.id && b.name) batchNameMap[b.id] = b.name;
              });
            }
            if (prod.variants) {
              prod.variants.forEach((v: any) => {
                if (v.batches) {
                  v.batches.forEach((b: any) => {
                    if (b.id && b.name) batchNameMap[b.id] = b.name;
                  });
                }
              });
            }
          });
        });

        rawData.forEach((a: any) => {
          const mType = a.movement_type || "";
          const upperType = mType.toUpperCase();
          let displayType = mType || "Adjustment";
          if (upperType.includes("EXCHANGE")) {
            if (upperType.includes("ONLINE_SALES_EXCHANGE") || upperType.includes("ONLINE_EXCHANGE_RETURN")) {
              displayType = "Online Sales Exchange";
            } else if (upperType.includes("ONLINE_EXCHANGE")) {
              displayType = "Online Exchange";
            } else {
              displayType = "Sales Exchange";
            }
          } else if (mType) {
            displayType = mType.split('_').map((word: string) => {
              if (word.toUpperCase() === 'PO') return 'PO';
              return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
            }).join(' ');
            
            // Remove "Offline" prefix across all movement types
            if (displayType.toLowerCase().startsWith('offline')) {
              displayType = displayType.replace(/^Offline\s+/i, '').trim();
            }
          }

          let source = "stock";
          if (upperType.includes("PURCHASE") || upperType === "DIRECT" || upperType.includes("PO_")) { source = "purchase"; }
          else if (upperType.includes("EXCHANGE")) { source = "exchange"; }
          else if (upperType.includes("RETURN")) { source = "return"; }
          else if (upperType.includes("SALES")) { source = "sales"; }

          const sid = a.supplier_id || a.datas?.supplier_id || a.reference_id;
          let finalDesc = a.description || `Stock ${displayType}`;
          if (source === "purchase" && sid && supplierNames[sid]) {
            finalDesc = `Supplier: ${supplierNames[sid]}`;
          }

          const products = (a.products || []) as any[];
          const dateStr = String(a.adjusted_date || a.created_at || new Date().toISOString());

          const productsList: any[] = [];
          products.forEach((prod: any) => {
            if (product && product.name && prod.name && prod.name.trim().toLowerCase() !== product.name.trim().toLowerCase()) {
              return;
            }

            // NEW FORMAT SUPPORT (StockMovementReadModel with stock_infos)
            if (prod.stock_infos !== undefined) {
              productsList.push({
                name: prod.name,
                variant: prod.variant_infos?.variant_name || prod.variant_infos?.name || null,
                batch: prod.batch_infos?.batch_name || prod.batch_infos?.name || null,
                stocks: Math.abs(prod.stock_infos?.stocks || 0),
                receivedStocks: Math.abs(prod.stock_infos?.stocks || 0),
                stocksBefore: prod.stock_infos?.stocks_before ?? null,
                serials: prod.serial_numbers || []
              });
              return;
            }

            // NEW FORMAT SUPPORT (StockMovementReadModel)
            if (prod.stocks_adjusted !== undefined) {
              productsList.push({
                name: prod.name,
                variant: prod.variant?.variant_name || null,
                batch: prod.batch?.batch_name || null,
                stocks: Math.abs(prod.stocks_adjusted),
                receivedStocks: Math.abs(prod.stocks_adjusted),
                stocksBefore: prod.stocks_before ?? null,
                serials: prod.serial_info?.serial_numbers || []
              });
              return;
            }

            // OLD FORMAT SUPPORT
            const baseQty = Number(prod.stocks || 0);

            if (prod.variants && prod.variants.length > 0) {
              prod.variants.forEach((v: any) => {
                if (v.batches && v.batches.length > 0) {
                  v.batches.forEach((b: any) => {
                    const sns = Array.isArray(b.serial_numbers?.serial_numbers)
                      ? b.serial_numbers.serial_numbers
                      : (Array.isArray(v.serial_numbers?.serial_numbers) ? v.serial_numbers.serial_numbers : []);
                    productsList.push({
                      name: prod.name,
                      variant: v.name || "",
                      batch: b.name || "",
                      stocks: Number(b.stocks ?? v.stocks ?? baseQty),
                      receivedStocks: Number(b.stocks ?? v.stocks ?? baseQty),
                      stocksBefore: b.stocks_before ?? v.stocks_before ?? prod.stocks_before ?? null,
                      serials: sns
                    });
                  });
                } else {
                  productsList.push({
                    name: prod.name,
                    variant: v.name || "",
                    batch: null,
                    stocks: Number(v.stocks ?? baseQty),
                    receivedStocks: Number(v.stocks ?? baseQty),
                    stocksBefore: v.stocks_before ?? prod.stocks_before ?? null,
                    serials: Array.isArray(v.serial_numbers?.serial_numbers) ? v.serial_numbers.serial_numbers : []
                  });
                }
              });
            } else if (prod.batches && prod.batches.length > 0) {
              prod.batches.forEach((b: any) => {
                const sns = Array.isArray(b.serial_numbers?.serial_numbers)
                  ? b.serial_numbers.serial_numbers
                  : (Array.isArray(prod.serial_numbers?.serial_numbers) ? prod.serial_numbers.serial_numbers : []);
                productsList.push({
                  name: prod.name,
                  variant: null,
                  batch: b.name || "",
                  stocks: Number(b.stocks ?? baseQty),
                  receivedStocks: Number(b.stocks ?? baseQty),
                  stocksBefore: b.stocks_before ?? prod.stocks_before ?? null,
                  serials: sns
                });
              });
            } else {
              productsList.push({
                name: prod.name,
                variant: null,
                batch: null,
                stocks: baseQty,
                receivedStocks: baseQty,
                stocksBefore: prod.stocks_before ?? null,
                serials: Array.isArray(prod.serial_numbers?.serial_numbers) ? prod.serial_numbers.serial_numbers : []
              });
            }
          });

          if (productsList.length > 0) {
            const matchedProduct = products.find((prod: any) => product && product.name && prod.name && prod.name.trim().toLowerCase() === product.name.trim().toLowerCase());
            const matchedProd = matchedProduct || products[0];
            const prodType = String(matchedProd?.type || a.type || "").toUpperCase();
            const rawQtyChange = matchedProd?.quantity_change ?? matchedProd?.stock_infos?.stocks ?? matchedProd?.stocks_adjusted ?? matchedProd?.stocks;
            const isDecrement = prodType === "DECREMENT"
              ? true
              : prodType === "INCREMENT"
                ? false
                : source === "exchange"
                  ? Number(rawQtyChange ?? 0) < 0
                  : source === "sales";
            const firstItem = productsList[0];
            rows.push({
              id: a.stock_movement_id || a.id || a.movement_id || a.adjustment_id || a._id,
              date: dateStr,
              description: finalDesc,
              displayType,
              source,
              isInc: !isDecrement,
              uiId: a.ui_id,
              variant: firstItem.variant,
              batch: firstItem.batch,
              stocks: firstItem.stocks,
              receivedStocks: firstItem.receivedStocks,
              stocksBefore: firstItem.stocksBefore,
              serials: firstItem.serials,
              productsList: productsList
            });
          }
        });



        const parseDate = (d?: any): number => {
          if (!d) return 0;
          if (d instanceof Date) return d.getTime();
          const str = String(d).trim().replace(" ", "T");
          const t = new Date(str.includes("T") ? (str.endsWith("Z") || str.includes("+") ? str : str + "Z") : str + "T00:00:00Z").getTime();
          return isNaN(t) ? new Date(str).getTime() || 0 : t;
        };

        rows.sort((a, b) => {
          const tB = parseDate(b.date);
          const tA = parseDate(a.date);
          if (tB !== tA) return tB - tA;
          const idB = String(b.id || b.uiId || "");
          const idA = String(a.id || a.uiId || "");
          return idB.localeCompare(idA);
        });
        setMovements(rows);
      })
      .catch(() => {
        setMovements([]);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [inventoryId, getData]);

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 h-full flex flex-col gap-4">
      <StockMovementsTable
        rows={movements}
        loading={loading}
        onViewDetails={(id) => navigate(`/stock-movement/${id}`)}
      />
    </div>
  );
};

export default StockMovementTab;
