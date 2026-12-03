import { useMemo, useState } from 'react';
import {
  X, Plus, Trash2, Layers, Sliders, Sparkles, Clock, Palette,
  Move, Camera
} from 'lucide-react';
import api from '../../../services/api';
import ImageUploadZone from './ImageUploadZone';
import PrintAreaEditor, { FRAME } from './PrintAreaEditor';
import { AreaMaskPanel, ColorPhotosTab, type ColorImage, type MaskStatus } from './MaskAndColorPhotos';

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

interface Variation {
  sku: string;
  color?: string;
  color_hex?: string;
  size?: string;
  material?: string;
  weight_gram?: number;
  base_cost: number;
  in_stock?: boolean;
}

interface PrintArea {
  key: string;
  label?: string;
  image?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  surface?: 'flat' | 'wrap';
  physical_width_cm?: number;
  physical_height_cm?: number;
  template_w?: number;
  template_h?: number;
  arc?: number;
  mask_image?: string;
  mask_status?: MaskStatus;
}

interface Props {
  blank: any | null; // null = tạo mới
  onClose: () => void;
  onSaved: () => void;
}

const emptyVar = (color = 'Trắng', color_hex = '#FFFFFF', size = 'L', base_cost = 85000): Variation => ({
  sku: `BLANK-${Date.now().toString().slice(-4)}-${size}`,
  color,
  color_hex,
  size,
  material: '100% Cotton 220gsm',
  weight_gram: 220,
  base_cost,
  in_stock: true
});

const emptyArea = (key = 'front', label = 'Mặt trước'): PrintArea => ({
  key,
  label,
  image: '',
  x: 275,
  y: 220,
  width: 250,
  height: 330,
  surface: 'flat',
  physical_width_cm: 30,
  physical_height_cm: 40
});

const PRINT_TECHNIQUES = [
  { id: 'DTG', name: 'In kỹ thuật số trực tiếp (DTG)', desc: 'Mực thấm sâu vào sợi vải, độ phân giải cao' },
  { id: 'DTF', name: 'In màng Pet nhiệt (DTF)', desc: 'Màu sắc rực rỡ trên mọi chất liệu vải' },
  { id: 'SCREEN', name: 'In lụa thủ công (Screen Print)', desc: 'Phù hợp đơn số lượng lớn, độ bền màu cao' },
  { id: 'EMBROIDERY', name: 'Thêu vi tính (Embroidery)', desc: 'Sang trọng, đường chỉ nổi cao cấp' },
  { id: 'UV', name: 'In UV phẳng / cuộn (UV Print)', desc: 'Chuyên dụng cho ly cốc, ốp lưng, mica' },
  { id: 'SUBLIMATION', name: 'In chuyển nhiệt (Sublimation)', desc: 'In toàn thân AOP trên vải polyester, gốm sứ' }
];

const APPAREL_SIZES = ['S', 'M', 'L', 'XL'];

// "Xanh Rêu" -> "XANHREU": bỏ dấu tiếng Việt để SKU chỉ còn A-Z0-9
const skuPart = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'D').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').trim();

// Mã màu trong SKU: nhiều chữ lấy chữ cái đầu ("Xanh Navy" -> XN), một chữ lấy 3 ký tự đầu ("Trắng" -> TRA)
const colorCode = (name: string) => {
  const words = skuPart(name).split(/\s+/).filter(Boolean);
  if (!words.length) return 'CLR';
  return words.length > 1 ? words.map(w => w[0]).join('').slice(0, 4) : words[0].slice(0, 3);
};

const uniqueSku = (base: string, taken: Set<string>) => {
  let sku = base;
  for (let n = 2; taken.has(sku); n++) sku = `${base}-${n}`;
  taken.add(sku);
  return sku;
};

const PRESET_COLORS = [
  { name: 'Trắng', hex: '#FFFFFF' },
  { name: 'Đen', hex: '#111827' },
  { name: 'Xám Melange', hex: '#9CA3AF' },
  { name: 'Xanh Navy', hex: '#1E3A8A' },
  { name: 'Nâu Gỗ / Đất', hex: '#78350F' },
  { name: 'Be / Kem', hex: '#F5F5DC' },
  { name: 'Đỏ Đô', hex: '#991B1B' },
  { name: 'Xanh Rêu', hex: '#14532D' }
];

export default function BlankFormModal({ blank, onClose, onSaved }: Props) {
  const [activeTab, setActiveTab] = useState<'info' | 'areas' | 'variants' | 'photos'>('info');

  // Tab 1: General Info
  const [title, setTitle] = useState(blank?.title || '');
  const [brand, setBrand] = useState(blank?.brand || 'VietCraft Original');
  const [category, setCategory] = useState(blank?.category || 'Thời trang');
  const [printTechnique, setPrintTechnique] = useState(blank?.print_technique || 'DTG');
  const [productionTime, setProductionTime] = useState(blank?.production_time || '1 - 3 ngày làm việc');
  const [defaultImage, setDefaultImage] = useState(blank?.default_image || '');
  const [description, setDescription] = useState(blank?.description || '');
  const [dimensionsInfo, setDimensionsInfo] = useState(blank?.dimensions_info || '');
  const [careInstructions, setCareInstructions] = useState(blank?.care_instructions || 'Giặt máy nước lạnh, lộn trái khi giặt và ủi, không dùng chất tẩy mạnh.');
  const [isActive, setIsActive] = useState(blank?.is_active ?? true);

  // Tab 2: Print Areas
  const [printAreas, setPrintAreas] = useState<PrintArea[]>(
    blank?.print_areas?.length ? blank.print_areas : [emptyArea('front', 'Mặt trước')]
  );
  const [selectedAreaIdx, setSelectedAreaIdx] = useState(0);

  // Tab 4: Ảnh thật theo màu
  const [colorImages, setColorImages] = useState<ColorImage[]>(blank?.color_images || []);

  // Tab 3: Variations
  const [variations, setVariations] = useState<Variation[]>(
    blank?.variations?.length ? blank.variations : [emptyVar('Trắng', '#FFFFFF', 'M', 85000), emptyVar('Đen', '#111827', 'L', 85000)]
  );
  const [bulkPrice, setBulkPrice] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Variation handlers
  const setVar = (i: number, f: keyof Variation, v: any) =>
    setVariations(prev => prev.map((x, idx) => {
      if (idx !== i) return x;
      const next = { ...x, [f]: v };
      // Gõ tên màu quen thuộc thì tự điền mã màu (nếu đang trống hoặc còn là trắng mặc định)
      if (f === 'color' && typeof v === 'string') {
        const preset = PRESET_COLORS.find(c => c.name.toLowerCase().split(' / ').some(n => n === v.trim().toLowerCase()));
        if (preset && (!x.color_hex || x.color_hex.toUpperCase() === '#FFFFFF')) next.color_hex = preset.hex;
      }
      return next;
    }));

  const isApparel = category === 'Thời trang';
  const [customColorName, setCustomColorName] = useState('');
  const [customColorHex, setCustomColorHex] = useState('#EC4899');

  // Thêm 1 màu: ưu tiên lấy lại bộ size + giá đã khai báo trên phôi; chỉ dùng bộ size mặc định khi phôi chưa có size chuẩn.
  const templateSizes = useMemo(() => {
    if (!isApparel) return [''];
    const distinct = Array.from(new Set(variations.map(v => (v.size || '').trim()).filter(Boolean)));
    if (blank?._id && distinct.length > 0) return distinct;
    // Khi tạo mới, giữ nguyên nếu xưởng đã thêm/sửa từ 2 size khác nhau trở lên ngoài cặp khởi tạo hoặc bất kỳ bộ size tuỳ chỉnh nào
    const firstColor = (variations[0]?.color || '').trim().toLowerCase();
    const firstColorSizes = variations
      .filter(v => (v.color || '').trim().toLowerCase() === firstColor && (v.size || '').trim())
      .map(v => (v.size || '').trim());
    if (firstColorSizes.length > 1) return Array.from(new Set(firstColorSizes));
    if (distinct.length > 2) return distinct;
    return APPAREL_SIZES;
  }, [isApparel, variations, blank?._id]);

  const addColor = (colorName: string, colorHex: string) => {
    const name = colorName.trim();
    const prefix = skuPart(title).split(/\s+/)[0] || 'BLANK';
    setVariations(prev => {
      const sameColor = prev.filter(v => (v.color || '').trim().toLowerCase() === name.toLowerCase());
      const hasSize = (s: string) => sameColor.some(v => (v.size || '').trim().toUpperCase() === s.toUpperCase());
      const taken = new Set(prev.map(v => v.sku));
      const fallbackCost = prev[0]?.base_cost || 85000;
      const fallbackWeight = prev[0]?.weight_gram || 220;
      const fallbackMaterial = prev[0]?.material || '100% Cotton 220gsm';
      const sizes = templateSizes;
      const added: Variation[] = sizes.filter(s => !hasSize(s)).map(s => {
        const ref = prev.find(v => (v.size || '').trim().toUpperCase() === s.toUpperCase());
        return {
          sku: uniqueSku([prefix, colorCode(name), s].filter(Boolean).join('-'), taken),
          color: name,
          color_hex: colorHex.toUpperCase(),
          size: s,
          material: ref?.material || fallbackMaterial,
          weight_gram: ref?.weight_gram ?? (s === '2XL' ? 260 : fallbackWeight),
          base_cost: ref?.base_cost ?? fallbackCost,
          in_stock: true
        };
      });
      return [...prev, ...added];
    });
  };

  const addCustomColor = () => {
    if (!customColorName.trim()) { setError('Nhập tên màu muốn thêm (VD: Hồng pastel).'); return; }
    if (!HEX_RE.test(customColorHex)) { setError('Mã màu cần dạng #RRGGBB.'); return; }
    setError('');
    addColor(customColorName, customColorHex);
    setCustomColorName('');
  };

  // Dòng mới chép màu/chất liệu/giá của dòng cuối để không bị mặc định thành "Trắng"
  const addVariationRow = () => setVariations(prev => {
    const last = prev[prev.length - 1];
    const base = last ? { ...last, size: '' } : emptyVar();
    const taken = new Set(prev.map(v => v.sku));
    return [...prev, { ...base, sku: uniqueSku(`${skuPart(title).split(/\s+/)[0] || 'BLANK'}-${colorCode(base.color || '')}-NEW`, taken), in_stock: true }];
  });

  const applyBulkPrice = () => {
    const priceNum = Number(bulkPrice);
    if (!priceNum || priceNum <= 0) return;
    setVariations(prev => prev.map(v => ({ ...v, base_cost: priceNum })));
    setBulkPrice('');
  };

  // Print area handlers
  const setArea = (i: number, f: keyof PrintArea, v: any) =>
    setPrintAreas(prev => prev.map((x, idx) => {
      if (idx !== i) return x;
      // Mask gắn với ảnh: đổi ảnh mặt in thì mask cũ không còn khớp
      if (f === 'image' && v !== x.image) return { ...x, image: v, mask_image: undefined, mask_status: undefined };
      return { ...x, [f]: v };
    }));

  const changeDefaultImage = (url: string) => {
    if (url !== defaultImage) {
      setPrintAreas(prev => prev.map(a => a.image ? a : { ...a, mask_image: undefined, mask_status: undefined }));
    }
    setDefaultImage(url);
  };

  const distinctColors = Array.from(
    variations.reduce((m, v) => {
      const name = (v.color || '').trim();
      if (name && !m.has(name)) m.set(name, v.color_hex);
      return m;
    }, new Map<string, string | undefined>())
  ).map(([name, hex]) => ({ name, hex }));

  const addPrintArea = () => {
    const nextKey = printAreas.some(a => a.key === 'back') ? `sleeve_${Date.now().toString().slice(-3)}` : 'back';
    const nextLabel = nextKey === 'back' ? 'Mặt sau' : 'Tay áo';
    const newArea = emptyArea(nextKey, nextLabel);
    setPrintAreas(prev => [...prev, newArea]);
    setSelectedAreaIdx(printAreas.length);
  };

  const submit = async () => {
    if (!title.trim()) {
      setError('Vui lòng nhập Tiêu đề phôi sản phẩm.');
      setActiveTab('info');
      return;
    }
    if (!category.trim()) {
      setError('Vui lòng chọn hoặc nhập Danh mục.');
      setActiveTab('info');
      return;
    }
    if (!defaultImage.trim()) {
      setError('Vui lòng tải lên hoặc dán URL Ảnh phôi đại diện.');
      setActiveTab('info');
      return;
    }
    if (variations.length === 0) {
      setError('Phôi cần ít nhất 1 biến thể SKU.');
      setActiveTab('variants');
      return;
    }
    if (variations.some(v => !v.sku?.trim() || v.base_cost <= 0)) {
      setError('Tất cả các biến thể cần có mã SKU và giá phôi > 0.');
      setActiveTab('variants');
      return;
    }
    const badHex = variations.find(v => v.color?.trim() && !HEX_RE.test(v.color_hex || ''));
    if (badHex) {
      setError(`Màu "${badHex.color}" cần mã màu HEX hợp lệ (dạng #RRGGBB) để mockup hiển thị đúng màu.`);
      setActiveTab('variants');
      return;
    }
    // Hai tên màu khác nhau mà cùng mã HEX thường là quên chọn màu (mockup sẽ ra giống hệt nhau)
    const colorByHex = new Map<string, string>();
    for (const v of variations) {
      const name = v.color?.trim();
      if (!name) continue;
      const hex = (v.color_hex || '').toUpperCase();
      const other = colorByHex.get(hex);
      if (other && other.toLowerCase() !== name.toLowerCase()) {
        setError(`Màu "${other}" và "${name}" đang cùng mã ${hex}. Bấm ô màu cạnh tên để chọn đúng màu cho "${name}".`);
        setActiveTab('variants');
        return;
      }
      colorByHex.set(hex, name);
    }
    const skuSeen = new Set<string>();
    const dupSku = variations.find(v => { const s = v.sku.trim().toUpperCase(); if (skuSeen.has(s)) return true; skuSeen.add(s); return false; });
    if (dupSku) {
      setError(`Mã SKU "${dupSku.sku}" bị trùng. Mỗi biến thể cần một SKU riêng.`);
      setActiveTab('variants');
      return;
    }

    setSaving(true);
    setError('');

    const payload = {
      title,
      brand,
      category,
      print_technique: printTechnique,
      production_time: productionTime,
      default_image: defaultImage,
      description,
      dimensions_info: dimensionsInfo,
      care_instructions: careInstructions,
      is_active: isActive,
      variations,
      print_areas: printAreas,
      color_images: colorImages.filter(ci =>
        distinctColors.some(c => c.name === ci.color) && printAreas.some(a => a.key === ci.area_key)),
    };

    try {
      if (blank?._id) {
        await api.put(`/api/blanks/${blank._id}`, payload);
      } else {
        await api.post('/api/blanks', payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Lưu phôi thất bại. Vui lòng kiểm tra lại dữ liệu.');
    } finally {
      setSaving(false);
    }
  };

  const currentArea = printAreas[selectedAreaIdx] || printAreas[0];
  const TAB_ORDER = ['info', 'areas', 'variants', 'photos'] as const;
  const nextTab = TAB_ORDER[TAB_ORDER.indexOf(activeTab) + 1];

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-5" onClick={onClose}>
      <div
        className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-800 border border-slate-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold tracking-wider px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 uppercase">
                Printify Standard Blueprint
              </span>
              <h3 className="font-bold text-lg text-slate-900">
                {blank ? 'Chỉnh sửa thông số phôi' : 'Khai báo phôi in mới'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cấu hình phôi thô, vị trí vùng in và ma trận biến thể đồng bộ với VietCraft POD Designer.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-200/60 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-white px-6 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'info'
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sliders className="w-4 h-4" />
            1. Thông tin & Ảnh phôi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('areas')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'areas'
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            2. Vùng in & Mặt in ({printAreas.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('variants')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'variants'
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Palette className="w-4 h-4" />
            3. Biến thể Màu / Size & Giá ({variations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('photos')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'photos'
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Camera className="w-4 h-4" />
            4. Ảnh theo màu
          </button>
        </div>

        {/* Error notification */}
        {error && (
          <div className="mx-6 mt-3 bg-rose-50 text-rose-700 text-xs px-3.5 py-2.5 rounded-xl border border-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')} className="text-rose-500 hover:text-rose-700"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* TAB 1: General Info */}
          {activeTab === 'info' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Tiêu đề phôi sản phẩm *
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="VD: Áo Thun Oversize Cotton 250gsm, Ly Sứ Men Mát 350ml..."
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Thương hiệu / Dòng phôi (Brand)
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                    value={brand}
                    onChange={e => setBrand(e.target.value)}
                    placeholder="VD: Bella+Canvas 3001, Gildan 5000, VietCraft Pro..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Danh mục phôi *
                  </label>
                  <select
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                  >
                    <option value="Thời trang">Thời trang (Áo thun, Hoodie, Sweater)</option>
                    <option value="Phụ kiện">Phụ kiện (Túi Tote, Nón, Khăn)</option>
                    <option value="Ly cốc & Bình">Ly cốc & Bình giữ nhiệt</option>
                    <option value="Trang trí nhà cửa">Trang trí nhà cửa (Tranh Canvas, Gối)</option>
                    <option value="Đồ lưu niệm">Đồ lưu niệm & Quà tặng</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Công nghệ in hỗ trợ
                  </label>
                  <select
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    value={printTechnique}
                    onChange={e => setPrintTechnique(e.target.value)}
                  >
                    {PRINT_TECHNIQUES.map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Thời gian sản xuất (SLA)
                  </label>
                  <div className="relative">
                    <input
                      className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                      value={productionTime}
                      onChange={e => setProductionTime(e.target.value)}
                      placeholder="1 - 3 ngày làm việc"
                    />
                    <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  </div>
                </div>
              </div>

              {/* Upload Ảnh phôi đại diện */}
              <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-200">
                <ImageUploadZone
                  value={defaultImage}
                  onChange={changeDefaultImage}
                  label="Ảnh phôi đại diện chính (Default Mockup) *"
                  aspectRatioHint="Khuyên dùng: Ảnh áo/phôi trơn nền trắng hoặc trong suốt PNG, tỷ lệ 1:1, tối thiểu 1000px"
                />
              </div>

              {/* Form dáng & Bảng size tóm tắt */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Thông số form dáng / Kích thước cơ bản
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    value={dimensionsInfo}
                    onChange={e => setDimensionsInfo(e.target.value)}
                    placeholder="VD: Dài 72cm × Rộng 54cm (Form Oversize Unisex dáng rộng)..."
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Hướng dẫn giặt / Bảo quản mực in
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    value={careInstructions}
                    onChange={e => setCareInstructions(e.target.value)}
                    placeholder="VD: Giặt máy nước lạnh, lộn trái khi giặt và ủi..."
                  />
                </div>
              </div>

              {/* Mô tả chi tiết */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Mô tả chất liệu & Cảm quan phôi
                </label>
                <textarea
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                  rows={3}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Mô tả định lượng vải (GSM), độ co giãn, công nghệ dệt không xơ giúp mực in bám chắc, không bong tróc..."
                />
              </div>

              {/* Trạng thái cung cấp */}
              <div className="flex items-center gap-2.5 pt-2">
                <input
                  type="checkbox"
                  id="blank-is-active"
                  checked={isActive}
                  onChange={e => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 border-slate-300"
                />
                <label htmlFor="blank-is-active" className="text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  Kích hoạt phôi ngay (Hiển thị tức thì trong Catalog cho các Seller kết nối)
                </label>
              </div>
            </div>
          )}

          {/* TAB 2: Print Areas & Multi-view Mockups */}
          {activeTab === 'areas' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-violet-600" />
                    Các góc nhìn & Vùng in (Print Areas)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Cấu hình từng mặt in (Mặt trước, mặt sau, tay áo, cuộn quanh thân). Mỗi mặt có thể có ảnh mockup riêng và tọa độ vùng in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addPrintArea}
                  className="px-3 py-1.5 bg-violet-50 text-violet-700 hover:bg-violet-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm mặt in mới
                </button>
              </div>

              {/* Print area selector chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {printAreas.map((area, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedAreaIdx(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 shrink-0 transition-all ${
                      selectedAreaIdx === idx
                        ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span>{area.label || area.key}</span>
                    <span className="text-[10px] opacity-70">({area.surface === 'wrap' ? 'Cuộn' : 'Phẳng'})</span>
                    {printAreas.length > 1 && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setPrintAreas(p => p.filter((_, i) => i !== idx));
                          if (selectedAreaIdx >= idx && selectedAreaIdx > 0) setSelectedAreaIdx(selectedAreaIdx - 1);
                        }}
                        className="hover:text-rose-300 ml-1 p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Current Print Area Editor */}
              {currentArea && (
                <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-5 p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  {/* Left: Metadata & Upload */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Mã vị trí (Key) *
                        </label>
                        <input
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                          value={currentArea.key}
                          onChange={e => setArea(selectedAreaIdx, 'key', e.target.value)}
                          placeholder="front, back, sleeve_left..."
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Tên hiển thị (Label) *
                        </label>
                        <input
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          value={currentArea.label || ''}
                          onChange={e => setArea(selectedAreaIdx, 'label', e.target.value)}
                          placeholder="Mặt trước, Mặt sau..."
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Kiểu bề mặt POD
                        </label>
                        <select
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                          value={currentArea.surface || 'flat'}
                          onChange={e => setArea(selectedAreaIdx, 'surface', e.target.value)}
                        >
                          <option value="flat">Phẳng (Áo thun, Canvas, Túi)</option>
                          <option value="wrap">Cuộn cong (Cốc sứ, Bình nước)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Kích thước in ngoài đời (cm)
                        </label>
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            type="number"
                            className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                            placeholder="W (cm)"
                            value={currentArea.physical_width_cm || ''}
                            onChange={e => setArea(selectedAreaIdx, 'physical_width_cm', Number(e.target.value))}
                          />
                          <input
                            type="number"
                            className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                            placeholder="H (cm)"
                            value={currentArea.physical_height_cm || ''}
                            onChange={e => setArea(selectedAreaIdx, 'physical_height_cm', Number(e.target.value))}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Upload Mockup riêng cho mặt in này */}
                    <div>
                      <ImageUploadZone
                        value={currentArea.image || ''}
                        onChange={url => setArea(selectedAreaIdx, 'image', url)}
                        label={`Ảnh phôi riêng cho "${currentArea.label || currentArea.key}" (để trống sẽ dùng ảnh phôi chính)`}
                        previewHeightClass="h-28"
                      />
                    </div>

                    <AreaMaskPanel
                      imageUrl={currentArea.image || defaultImage}
                      maskImage={currentArea.mask_image}
                      maskStatus={currentArea.mask_status}
                      onChange={patch => setPrintAreas(prev => prev.map((x, idx) => idx === selectedAreaIdx ? { ...x, ...patch } : x))}
                    />

                    {/* Tọa độ pixel thu gọn để không phải nhập tay; chỉ mở khi cần chỉnh chính xác từng px */}
                    <details className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <summary className="cursor-pointer select-none text-[11px] font-medium text-slate-600 flex items-center justify-between">
                        <span>Thông số pixel (nâng cao)</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {currentArea.x}, {currentArea.y} · {currentArea.width}×{currentArea.height}px
                        </span>
                      </summary>
                      <div className="grid grid-cols-4 gap-2 pt-2.5 mt-2 border-t border-slate-100">
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">Tọa độ X</label>
                          <input
                            type="number"
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-mono"
                            value={currentArea.x}
                            onChange={e => setArea(selectedAreaIdx, 'x', Number(e.target.value))}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">Tọa độ Y</label>
                          <input
                            type="number"
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-mono"
                            value={currentArea.y}
                            onChange={e => setArea(selectedAreaIdx, 'y', Number(e.target.value))}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">Rộng (W)</label>
                          <input
                            type="number"
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-mono"
                            value={currentArea.width}
                            onChange={e => setArea(selectedAreaIdx, 'width', Number(e.target.value))}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">Cao (H)</label>
                          <input
                            type="number"
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-mono"
                            value={currentArea.height}
                            onChange={e => setArea(selectedAreaIdx, 'height', Number(e.target.value))}
                          />
                        </div>
                      </div>
                    </details>
                  </div>

                  {/* Right: Interactive Drag & Drop Canvas */}
                  <div className="flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 p-4">
                    <div className="w-full max-w-[420px] flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Move className="w-3.5 h-3.5 text-violet-600" />
                        Kéo thả để đặt & đổi cỡ vùng in
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {currentArea.width}×{currentArea.height}px
                      </span>
                    </div>

                    <div className="w-full max-w-[420px]">
                      <PrintAreaEditor
                        image={currentArea.image || defaultImage}
                        box={{ x: currentArea.x, y: currentArea.y, width: currentArea.width, height: currentArea.height }}
                        label={currentArea.physical_width_cm && currentArea.physical_height_cm
                          ? `${currentArea.label || currentArea.key} · ${currentArea.physical_width_cm}×${currentArea.physical_height_cm} cm`
                          : (currentArea.label || currentArea.key)}
                        onChange={b => setPrintAreas(prev => prev.map((x, idx) => idx === selectedAreaIdx ? { ...x, ...b } : x))}
                      />
                    </div>

                    <div className="w-full max-w-[420px] flex flex-wrap items-center justify-center gap-1.5 mt-3">
                      <button
                        type="button"
                        onClick={() => setArea(selectedAreaIdx, 'x', Math.round((FRAME - currentArea.width) / 2))}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        Căn giữa ngang
                      </button>
                      <button
                        type="button"
                        onClick={() => setArea(selectedAreaIdx, 'y', Math.round((FRAME - currentArea.height) / 2))}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        Căn giữa dọc
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintAreas(prev => prev.map((x, idx) => idx === selectedAreaIdx ? { ...x, x: 240, y: 190, width: 320, height: 410 } : x))}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        Giữa áo
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintAreas(prev => prev.map((x, idx) => idx === selectedAreaIdx ? { ...x, x: 450, y: 225, width: 115, height: 115 } : x))}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        Ngực trái
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintAreas(prev => prev.map((x, idx) => idx === selectedAreaIdx ? { ...x, x: 80, y: 80, width: 640, height: 640 } : x))}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        Toàn khung
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-400 mt-2 text-center">
                      Kéo khung để di chuyển, kéo 4 góc/4 cạnh để đổi cỡ, hoặc kéo trực tiếp trên ảnh để vẽ vùng mới (hỗ trợ phím mũi tên để vi chỉnh).
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Ảnh thật theo màu */}
          {activeTab === 'photos' && (
            <ColorPhotosTab
              colors={distinctColors}
              areas={printAreas}
              defaultImage={defaultImage}
              value={colorImages}
              onChange={setColorImages}
            />
          )}

          {/* TAB 3: Variations Matrix & Pricing */}
          {activeTab === 'variants' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-violet-50/70 p-3.5 rounded-xl border border-violet-100">
                <div>
                  <span className="text-xs font-bold text-violet-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                    Thêm nhanh bộ kích thước chuẩn (Quick Presets)
                  </span>
                  <p className="text-[11px] text-violet-700/80">
                    {isApparel
                      ? `Bấm một màu để sinh theo bộ size (${templateSizes.join(', ')}) và giá phôi hiện có:`
                      : 'Bấm một màu để thêm 1 biến thể kèm mã màu:'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {PRESET_COLORS.map(c => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => addColor(c.name, c.hex)}
                      className="px-2.5 py-1 bg-white hover:bg-violet-100 border border-violet-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <span className="w-3 h-3 rounded-full border border-slate-300 shrink-0" style={{ backgroundColor: c.hex }} />
                      + {c.name}
                    </button>
                  ))}
                </div>
                {/* Màu riêng của xưởng: tên + mã màu tuỳ ý */}
                <div className="w-full flex items-center gap-1.5 flex-wrap pt-2.5 border-t border-violet-100">
                  <span className="text-[11px] font-semibold text-violet-950">Màu khác:</span>
                  <input
                    type="color"
                    className="w-7 h-7 rounded border border-violet-200 cursor-pointer p-0 shrink-0"
                    value={HEX_RE.test(customColorHex) && customColorHex.length === 7 ? customColorHex : '#000000'}
                    onChange={e => setCustomColorHex(e.target.value.toUpperCase())}
                    title="Chọn mã màu"
                  />
                  <input
                    className="w-24 px-2 py-1 border border-violet-200 rounded-lg text-xs font-mono uppercase"
                    value={customColorHex}
                    onChange={e => setCustomColorHex(e.target.value.trim())}
                    placeholder="#EC4899"
                  />
                  <input
                    className="flex-1 min-w-40 px-2 py-1 border border-violet-200 rounded-lg text-xs"
                    value={customColorName}
                    onChange={e => setCustomColorName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomColor(); } }}
                    placeholder="Tên màu, VD: Hồng pastel, Vàng mù tạt..."
                  />
                  <button
                    type="button"
                    onClick={addCustomColor}
                    className="px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm màu
                  </button>
                </div>
              </div>

              {/* Bulk price tool */}
              <div className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">Áp giá đồng loạt:</span>
                  <input
                    type="number"
                    className="w-28 px-2 py-1 text-xs border border-slate-300 rounded-lg"
                    placeholder="VD: 85000"
                    value={bulkPrice}
                    onChange={e => setBulkPrice(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={applyBulkPrice}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                  >
                    Áp dụng tất cả
                  </button>
                </div>
                <button
                  type="button"
                  onClick={addVariationRow}
                  className="text-violet-600 text-xs font-semibold flex items-center gap-1 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm dòng biến thể
                </button>
              </div>

              {/* Variations Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                        <th className="py-2.5 px-3">Mã SKU *</th>
                        <th className="py-2.5 px-3">Màu sắc & Swatch</th>
                        <th className="py-2.5 px-3">Kích cỡ</th>
                        <th className="py-2.5 px-3">Chất liệu</th>
                        <th className="py-2.5 px-3">Trọng lượng (g)</th>
                        <th className="py-2.5 px-3">Giá phôi (VNĐ) *</th>
                        <th className="py-2.5 px-3 text-center">Kho hàng</th>
                        <th className="py-2.5 px-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {variations.map((v, i) => (
                        <tr key={i} className="hover:bg-slate-50/60 transition-colors">
                          <td className="p-2 min-w-[140px]">
                            <input
                              className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-xs focus:ring-1 focus:ring-violet-500 focus:border-violet-500"
                              placeholder="SKU-001"
                              value={v.sku}
                              onChange={e => setVar(i, 'sku', e.target.value)}
                            />
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                className="w-6 h-6 rounded border border-slate-200 cursor-pointer p-0 shrink-0"
                                value={v.color_hex || '#FFFFFF'}
                                onChange={e => setVar(i, 'color_hex', e.target.value)}
                                title="Chọn màu trực quan"
                              />
                              <input
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                                placeholder="Tên màu"
                                value={v.color || ''}
                                onChange={e => setVar(i, 'color', e.target.value)}
                              />
                            </div>
                          </td>
                          <td className="p-2 w-20">
                            <input
                              className="w-full px-2 py-1 border border-slate-200 rounded text-xs text-center font-bold"
                              placeholder="Size"
                              value={v.size || ''}
                              onChange={e => setVar(i, 'size', e.target.value)}
                            />
                          </td>
                          <td className="p-2 min-w-[120px]">
                            <input
                              className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                              placeholder="Chất liệu"
                              value={v.material || ''}
                              onChange={e => setVar(i, 'material', e.target.value)}
                            />
                          </td>
                          <td className="p-2 w-24">
                            <input
                              type="number"
                              className="w-full px-2 py-1 border border-slate-200 rounded text-xs text-center"
                              placeholder="200"
                              value={v.weight_gram || ''}
                              onChange={e => setVar(i, 'weight_gram', Number(e.target.value))}
                            />
                          </td>
                          <td className="p-2 w-28">
                            <input
                              type="number"
                              className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-bold text-violet-700 text-right"
                              placeholder="85000"
                              value={v.base_cost || ''}
                              onChange={e => setVar(i, 'base_cost', Number(e.target.value))}
                            />
                          </td>
                          <td className="p-2 text-center w-24">
                            <button
                              type="button"
                              onClick={() => setVar(i, 'in_stock', !v.in_stock)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                                v.in_stock !== false
                                  ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                  : 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                              }`}
                            >
                              {v.in_stock !== false ? 'Còn hàng' : 'Tạm hết'}
                            </button>
                          </td>
                          <td className="p-2 text-center w-10">
                            <button
                              type="button"
                              onClick={() => setVariations(p => p.filter((_, idx) => idx !== i))}
                              className="text-slate-400 hover:text-rose-600 p-1"
                              disabled={variations.length === 1}
                              title="Xóa biến thể"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-xs text-slate-500">
            {activeTab === 'info' && 'Bước 1: Điền thông tin phôi & Tải ảnh mockup.'}
            {activeTab === 'areas' && `Bước 2: Căn chỉnh ${printAreas.length} vùng in cho bộ thiết kế.`}
            {activeTab === 'variants' && `Bước 3: Hoàn thiện ${variations.length} biến thể SKU & Giá phôi.`}
            {activeTab === 'photos' && 'Bước 4 (không bắt buộc): Ảnh chụp thật cho từng màu.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 hover:bg-white text-slate-700 transition-colors"
            >
              Hủy
            </button>
            {nextTab && (
              <button
                type="button"
                onClick={() => setActiveTab(nextTab)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-violet-300 text-violet-700 hover:bg-violet-50 transition-colors flex items-center gap-1"
              >
                Tiếp tục
              </button>
            )}
            {/* Lưu được ở mọi bước: thiếu gì submit() sẽ báo lỗi và chuyển tới đúng tab */}
            <button
              type="button"
              onClick={submit}
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-700 text-white shadow-xs disabled:opacity-50 transition-colors flex items-center gap-1.5"
            >
              {saving ? 'Đang lưu...' : (blank ? 'Cập nhật phôi' : 'Lưu & Khai báo phôi')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
