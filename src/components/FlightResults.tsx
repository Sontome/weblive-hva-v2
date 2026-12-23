import React, { useState } from 'react';
import { Plane, Clock, Users, Copy, ChevronDown, GraduationCap } from 'lucide-react';
import { toast } from 'sonner';
import { BookingModal } from './BookingModal';
import { VNABookingModal } from './VNABookingModal';
import { OtherAirlinesModal } from './OtherAirlinesModal';
import { SunPQModal, calculateSunPQFinalPrice } from './SunPQModal';
import { SunPQFlightCard } from './SunPQFlightCard';
import ChangeTicketSunModal from './change-ticket-sun/ChangeTicketSunModal';
import type { SunPQTrip } from '@/types/sunpq';
import { getPremiaBaggageLabel } from '@/services/premiaService';
import { Button } from './ui/button';
import { useRouteDiscounts } from '@/hooks/useRouteDiscounts';
import { ChangeTicketModal } from './change-ticket/ChangeTicketModal';
import { RefreshCw } from 'lucide-react';
import { CheckSTUVNAModal } from './CheckSTUVNAModal';
import { ChangeTicketVJModal } from './change-ticket-vj/ChangeTicketVJModal';
import type { HoldTicketSegmentInput } from '@/types/heldTicket';
import { useTicketRulesDataset } from '@/hooks/useTicketRules';
import { applyTicketRules, formatNotesLine } from '@/services/ticketRuleEngine';
import type { RuleSegmentInput } from '@/types/ticketRules';
import { getVjBaggageText, hasEco0, placeEco0Last, VJ_ECO0, VJ_ECO0_LABEL, VJ_NO_BAGGAGE_TEXT } from '@/lib/vjFare';
import { connectionWait, type VnaSegment, type VnaItineraryV5 } from '@/lib/vnaItinerary';

const toIsoDate = (s?: string): string => {
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
};

const buildVJHeldSegments = (flight: any): HoldTicketSegmentInput[] => {
  const segs: HoldTicketSegmentInput[] = [];
  const out = (flight?.['chiều đi'] ?? flight?.['chiều_đi']) as any;
  const ret = (flight?.['chiều về'] ?? flight?.['chiều_về']) as any;
  if (out?.nơi_đi && out?.nơi_đến) {
    segs.push({
      departure_airport: out.nơi_đi,
      arrival_airport: out.nơi_đến,
      departure_date: toIsoDate(out.ngày_cất_cánh),
      departure_time: out.giờ_cất_cánh || '',
      trip: `${out.nơi_đi}-${out.nơi_đến}`,
    });
  }
  if (ret?.nơi_đi && ret?.nơi_đến) {
    segs.push({
      departure_airport: ret.nơi_đi,
      arrival_airport: ret.nơi_đến,
      departure_date: toIsoDate(ret.ngày_cất_cánh),
      departure_time: ret.giờ_cất_cánh || '',
      trip: `${ret.nơi_đi}-${ret.nơi_đến}`,
    });
  }
  return segs;
};

const VNA_DOI_TUONGS = ['VFR', 'ADT', 'STU'] as const;

// Đối tượng giữ vé VNA luôn theo type đã chọn lúc tìm kiếm (ptcCode).
// Fallback: nhãn loại vé trên kết quả (hành_lý_vna) nếu không có ptcCode.
const resolveVnaDoiTuong = (
  ptcCode: string | undefined,
  flight: FlightResult | null
): 'VFR' | 'ADT' | 'STU' | undefined => {
  if (ptcCode && (VNA_DOI_TUONGS as readonly string[]).includes(ptcCode)) {
    return ptcCode as 'VFR' | 'ADT' | 'STU';
  }
  const label = flight?.['thông_tin_chung']?.hành_lý_vna;
  return (VNA_DOI_TUONGS as readonly string[]).includes(label as any)
    ? (label as 'VFR' | 'ADT' | 'STU')
    : undefined;
};

interface FlightLeg {
  hãng: string;
  id: string;
  nơi_đi: string;
  nơi_đến: string;
  giờ_cất_cánh: string;
  ngày_cất_cánh: string;
  thời_gian_bay: string;
  thời_gian_chờ: string;
  giờ_hạ_cánh: string;
  ngày_hạ_cánh: string;
  số_điểm_dừng: string;
  điểm_dừng_1: string;
  điểm_dừng_2: string;
  loại_vé: string;
  BookingKey?: string;
}

interface VNAFlightLeg {
  segments?: VnaSegment[];
  hãng: string;
  id: string;
  nơi_đi: string;
  nơi_đến: string;
  giờ_cất_cánh: string;
  ngày_cất_cánh: string;
  thời_gian_bay: string;
  thời_gian_chờ: string;
  giờ_hạ_cánh: string;
  ngày_hạ_cánh: string;
  số_điểm_dừng: string;
  điểm_dừng_1: string;
  điểm_dừng_2: string;
  loại_vé: string;
}

interface FlightInfo {
  giá_vé: string;
  giá_vé_gốc: string;
  phí_nhiên_liệu: string;
  thuế_phí_công_cộng: string;
  số_ghế_còn: string;
  hành_lý_vna: string;
}

interface FlightResult {
  vnaItinerary?: VnaItineraryV5;
  'chiều đi'?: FlightLeg;
  'chiều về'?: FlightLeg;
  'chiều_đi'?: VNAFlightLeg;
  'chiều_về'?: VNAFlightLeg;
  'thông_tin_chung': FlightInfo;
}

interface FlightResultsProps {
  results: FlightResult[];
  vjetResults: FlightResult[];
  vnaResults: FlightResult[];
  sunpqResults?: SunPQTrip[];
  sunpqLowerFare?: any;
  premiaResults?: FlightResult[];
  isLoading: boolean;
  selectedAirline: 'all' | 'VJ' | 'VNA';
  selectedFlightType: 'all' | 'direct' | 'connecting';
  searchData?: {
    tripType: 'OW' | 'RT';
    adults: number;
    children: number;
    oneWayFee: number;
    roundTripFeeVietjet: number;
    roundTripFeeVNA: number;
    roundTripFeeOther: number;
    // VNA thresholds and discounts (5 tiers)
    vnaThreshold1: number;
    vnaDiscountOW1: number;
    vnaDiscountRT1: number;
    vnaThreshold2: number;
    vnaDiscountOW2: number;
    vnaDiscountRT2: number;
    vnaThreshold3: number;
    vnaDiscountOW3: number;
    vnaDiscountRT3: number;
    vnaThreshold4: number;
    vnaDiscountOW4: number;
    vnaDiscountRT4: number;
    vnaThreshold5: number;
    vnaDiscountOW5: number;
    vnaDiscountRT5: number;
    // Vietjet thresholds and discounts (5 tiers)
    vietjetThreshold1: number;
    vietjetDiscountOW1: number;
    vietjetDiscountRT1: number;
    vietjetThreshold2: number;
    vietjetDiscountOW2: number;
    vietjetDiscountRT2: number;
    vietjetThreshold3: number;
    vietjetDiscountOW3: number;
    vietjetDiscountRT3: number;
    vietjetThreshold4: number;
    vietjetDiscountOW4: number;
    vietjetDiscountRT4: number;
    vietjetThreshold5: number;
    vietjetDiscountOW5: number;
    vietjetDiscountRT5: number;
    // Other airlines thresholds and discounts (5 tiers)
    otherThreshold1: number;
    otherDiscountOW1: number;
    otherDiscountRT1: number;
    otherThreshold2: number;
    otherDiscountOW2: number;
    otherDiscountRT2: number;
    otherThreshold3: number;
    otherDiscountOW3: number;
    otherDiscountRT3: number;
    otherThreshold4: number;
    otherDiscountOW4: number;
    otherDiscountRT4: number;
    otherThreshold5: number;
    otherDiscountOW5: number;
    otherDiscountRT5: number;
    // Premia (YP)
    ypOneWayFee?: number;
    ypRoundTripFee?: number;
    ypThreshold1?: number;
    ypDiscountOW1?: number;
    ypDiscountRT1?: number;
    ypThreshold2?: number;
    ypDiscountOW2?: number;
    ypDiscountRT2?: number;
    ypThreshold3?: number;
    ypDiscountOW3?: number;
    ypDiscountRT3?: number;
    ypThreshold4?: number;
    ypDiscountOW4?: number;
    ypDiscountRT4?: number;
    ypThreshold5?: number;
    ypDiscountOW5?: number;
    ypDiscountRT5?: number;
    // PTC type used at search time (VFR/ADT/STU) — drives the VNA hold form
    ptcCode?: string;
  } | null;
  apiStatus: { vj: string; vna: string };
  searchMessages?: string[];
  hasSearched?: boolean;
  vietjetDomesticError?: boolean;
  onVJBookingSuccess?: (pnr: string) => void;
  onVNABookingSuccess?: (pnr: string) => void;
  canSearchStudentFares?: boolean;
  onSearchStudentFares?: () => void;
}

// Airline names for display
const AIRLINE_NAMES: Record<string, string> = {
  'OZ': 'Asiana',
  'TW': 'Tway',
  'LJ': 'Jin Air',
  'BX': 'Air Busan',
  'KE': 'Korean Air',
  '7C': 'Jeju',
  'YP': 'Premia',
  'RS': 'Air Seoul',
};

// SunPQ: ưu tiên hạng vé trước giá vé cho vé đầu tiên
const SUNPQ_CLASS_PRIORITY = ['V','Y','W','B','H','K','L','M','N','Q','T','O','R','U','S','G','A','X'];

const getSunPQClassRank = (classCode?: string): number => {
  if (!classCode) return 999;
  const idx = SUNPQ_CLASS_PRIORITY.indexOf(classCode.trim().toUpperCase());
  return idx === -1 ? 999 : idx;
};

const getSunPQTripBasePrice = (trip: SunPQTrip): number => {
  const tic = trip.thông_tin_chung as any;
  if (tic?.giá_vé != null) return Number(tic.giá_vé) || 0;
  return Number(trip.chiều_đi?.giá_vé_gốc || 0) + Number(trip.chiều_về?.giá_vé_gốc || 0);
};

const getSunPQTripClassRank = (trip: SunPQTrip): [number, number] => [
  getSunPQClassRank(trip.chiều_đi?.loại_vé),
  getSunPQClassRank(trip.chiều_về?.loại_vé),
];

const getPreferredSunPQTrip = (trips: SunPQTrip[]): SunPQTrip | null => {
  if (!trips.length) return null;
  return [...trips].sort((a, b) => {
    const aRank = getSunPQTripClassRank(a);
    const bRank = getSunPQTripClassRank(b);
    if (aRank[0] !== bRank[0]) return aRank[0] - bRank[0];
    if (aRank[1] !== bRank[1]) return aRank[1] - bRank[1];
    return getSunPQTripBasePrice(a) - getSunPQTripBasePrice(b);
  })[0];
};

const FlightResults: React.FC<FlightResultsProps> = ({
  results, 
  vjetResults,
  vnaResults,
  sunpqResults = [],
  sunpqLowerFare = null,
  premiaResults = [],
  isLoading, 
  selectedAirline, 
  selectedFlightType,
  searchData,
  apiStatus,
  searchMessages = [],
  hasSearched = false,
  vietjetDomesticError = false,
  onVJBookingSuccess,
  onVNABookingSuccess,
  canSearchStudentFares = false,
  onSearchStudentFares,
}) => {
  const [expandedDetails, setExpandedDetails] = useState<{ [key: number]: boolean }>({});
  const [expandedItinerary, setExpandedItinerary] = useState<{ [key: number]: boolean }>({});
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [vnaBookingModalOpen, setVnaBookingModalOpen] = useState(false);
  const [selectedFlight, setSelectedFlight] = useState<FlightResult | null>(null);
  const [otherAirlinesModalOpen, setOtherAirlinesModalOpen] = useState(false);
  const [sunpqModalOpen, setSunpqModalOpen] = useState(false);
  const [premiaExpanded, setPremiaExpanded] = useState(false);
  const { getDiscount: getRouteDiscount } = useRouteDiscounts();
  const [changeTicketOpen, setChangeTicketOpen] = useState(false);
  const [changeTicketFlight, setChangeTicketFlight] = useState<FlightResult | null>(null);
  const [sunChangeTrip, setSunChangeTrip] = useState<SunPQTrip | null>(null);
  const [changeVJOpen, setChangeVJOpen] = useState(false);
  const [changeVJFlight, setChangeVJFlight] = useState<FlightResult | null>(null);
  const [stuModalOpen, setStuModalOpen] = useState(false);
  const [stuFlight, setStuFlight] = useState<FlightResult | null>(null);
  const [studentPriceMap, setStudentPriceMap] = useState<Map<FlightResult, number>>(new Map());
  const { data: rulesDataset } = useTicketRulesDataset();

  const buildRuleSegments = (result: FlightResult): RuleSegmentInput[] => {
    if (result.vnaItinerary) {
      return [result.vnaItinerary.chiều_đi, result.vnaItinerary.chiều_về ?? []].flatMap((segments, legIndex) =>
        segments.map((segment, index) => ({
          airline: segment.hãng,
          from: segment.nơi_đi,
          to: segment.nơi_đến,
          departure_time: segment.giờ_cất_cánh,
          arrival_time: segment.giờ_hạ_cánh,
          departure_date: segment.ngày_cất_cánh,
          segment_order: index + 1,
          leg_index: legIndex,
          leg_size: segments.length,
        })),
      );
    }
    const segs: RuleSegmentInput[] = [];
    const out = (result as any)['chiều đi'] ?? (result as any)['chiều_đi'];
    const ret = (result as any)['chiều về'] ?? (result as any)['chiều_về'];
    if (out) {
      const outLegSize = out.số_điểm_dừng === '0' ? 1 : out.số_điểm_dừng === '1' ? 2 : out.số_điểm_dừng === '2' ? 3 : 1;
      segs.push({
        airline: out.hãng,
        from: out.nơi_đi,
        to: out.nơi_đến,
        departure_time: out.giờ_cất_cánh,
        arrival_time: out.giờ_hạ_cánh,
        departure_date: out.ngày_cất_cánh,
        segment_order: 1,
        leg_index: 0,
        leg_size: outLegSize,
      });
    }
    if (ret) {
      const retLegSize = ret.số_điểm_dừng === '0' ? 1 : ret.số_điểm_dừng === '1' ? 2 : ret.số_điểm_dừng === '2' ? 3 : 1;
      segs.push({
        airline: ret.hãng,
        from: ret.nơi_đi,
        to: ret.nơi_đến,
        departure_time: ret.giờ_cất_cánh,
        arrival_time: ret.giờ_hạ_cánh,
        departure_date: ret.ngày_cất_cánh,
        segment_order: 1,
        leg_index: 1,
        leg_size: retLegSize,
      });
    }
    return segs;
  };

  const computeRuleEffects = (result: FlightResult) => {
    if (!rulesDataset) return null;
    return applyTicketRules({ segments: buildRuleSegments(result), raw: result }, rulesDataset);
  };

  const toggleDetails = (index: number) => {
    setExpandedDetails(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const toggleItinerary = (index: number) => {
    setExpandedItinerary(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const formatPrice = (price: string) => {
    return new Intl.NumberFormat('ko-KR').format(parseInt(price));
  };

  const formatPriceForCopy = (price: number) => {
    // Round to nearest hundred
    const roundedPrice = Math.round(price / 100) * 100;
    // Format with dots as thousand separators
    return new Intl.NumberFormat('de-DE').format(roundedPrice);
  };

  const formatPriceForDisplay = (price: number) => {
    // Round to nearest hundred and format with dots
    const roundedPrice = Math.round(price / 100) * 100;
    return new Intl.NumberFormat('de-DE').format(roundedPrice);
  };

  const calculateFinalPrice = (originalPrice: string, flightResult?: any) => {
    const basePrice = parseInt(originalPrice);
    if (!searchData) return basePrice;
  
    let finalPrice = basePrice;
  
    // Xác định hãng bay
    let isVNA = false;
    let isVJ = false;
    let isOther = false;
    let isYP = false;
    if (flightResult && flightResult['chiều_đi']) {
      const hang = flightResult['chiều_đi'].hãng;
      isVNA = hang === 'VNA';
      isVJ = hang === 'VJ';
      isYP = hang === 'YP';
      isOther = !isVNA && !isVJ && !isYP;
    }

    if (isYP) {
      // Premia dùng cấu hình phí riêng
      finalPrice += searchData.tripType === 'OW'
        ? (searchData.ypOneWayFee || 0)
        : (searchData.ypRoundTripFee || 0);
      const isOW = searchData.tripType === 'OW';
      for (const tier of [5, 4, 3, 2, 1]) {
        const threshold = Number((searchData as any)[`ypThreshold${tier}`] || 0);
        if (threshold > 0 && basePrice > threshold) {
          finalPrice -= Number((searchData as any)[`ypDiscount${isOW ? 'OW' : 'RT'}${tier}`] || 0);
          break;
        }
      }
      return finalPrice;
    }

    if (searchData.tripType === 'OW') {
      finalPrice += searchData.oneWayFee;
    } else {
      if (isVNA) {
        finalPrice += searchData.roundTripFeeVNA;
      } else if (isVJ) {
        finalPrice += searchData.roundTripFeeVietjet;
      } else {
        finalPrice += searchData.roundTripFeeOther || 0;
      }
    }
  
    // Áp dụng discount nếu vượt threshold (5 tiers)
    const isOneWay = searchData.tripType === 'OW';
    if (isVNA) {
      if (basePrice > (searchData.vnaThreshold5 || 0) && (searchData.vnaThreshold5 || 0) > 0) {
        const discount = isOneWay ? (searchData.vnaDiscountOW5 || 0) : (searchData.vnaDiscountRT5 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vnaThreshold4 || 0) && (searchData.vnaThreshold4 || 0) > 0) {
        const discount = isOneWay ? (searchData.vnaDiscountOW4 || 0) : (searchData.vnaDiscountRT4 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vnaThreshold3 || 0) && (searchData.vnaThreshold3 || 0) > 0) {
        const discount = isOneWay ? (searchData.vnaDiscountOW3 || 0) : (searchData.vnaDiscountRT3 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vnaThreshold2 || 0) && (searchData.vnaThreshold2 || 0) > 0) {
        const discount = isOneWay ? (searchData.vnaDiscountOW2 || 0) : (searchData.vnaDiscountRT2 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vnaThreshold1 || 0) && (searchData.vnaThreshold1 || 0) > 0) {
        const discount = isOneWay ? (searchData.vnaDiscountOW1 || 0) : (searchData.vnaDiscountRT1 || 0);
        finalPrice -= discount;
      }
    } else if (isVJ) {
      if (basePrice > (searchData.vietjetThreshold5 || 0) && (searchData.vietjetThreshold5 || 0) > 0) {
        const discount = isOneWay ? (searchData.vietjetDiscountOW5 || 0) : (searchData.vietjetDiscountRT5 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vietjetThreshold4 || 0) && (searchData.vietjetThreshold4 || 0) > 0) {
        const discount = isOneWay ? (searchData.vietjetDiscountOW4 || 0) : (searchData.vietjetDiscountRT4 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vietjetThreshold3 || 0) && (searchData.vietjetThreshold3 || 0) > 0) {
        const discount = isOneWay ? (searchData.vietjetDiscountOW3 || 0) : (searchData.vietjetDiscountRT3 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vietjetThreshold2 || 0) && (searchData.vietjetThreshold2 || 0) > 0) {
        const discount = isOneWay ? (searchData.vietjetDiscountOW2 || 0) : (searchData.vietjetDiscountRT2 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.vietjetThreshold1 || 0) && (searchData.vietjetThreshold1 || 0) > 0) {
        const discount = isOneWay ? (searchData.vietjetDiscountOW1 || 0) : (searchData.vietjetDiscountRT1 || 0);
        finalPrice -= discount;
      }
    } else {
      // Other airlines
      if (basePrice > (searchData.otherThreshold5 || 0) && (searchData.otherThreshold5 || 0) > 0) {
        const discount = isOneWay ? (searchData.otherDiscountOW5 || 0) : (searchData.otherDiscountRT5 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.otherThreshold4 || 0) && (searchData.otherThreshold4 || 0) > 0) {
        const discount = isOneWay ? (searchData.otherDiscountOW4 || 0) : (searchData.otherDiscountRT4 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.otherThreshold3 || 0) && (searchData.otherThreshold3 || 0) > 0) {
        const discount = isOneWay ? (searchData.otherDiscountOW3 || 0) : (searchData.otherDiscountRT3 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.otherThreshold2 || 0) && (searchData.otherThreshold2 || 0) > 0) {
        const discount = isOneWay ? (searchData.otherDiscountOW2 || 0) : (searchData.otherDiscountRT2 || 0);
        finalPrice -= discount;
      } else if (basePrice > (searchData.otherThreshold1 || 0) && (searchData.otherThreshold1 || 0) > 0) {
        const discount = isOneWay ? (searchData.otherDiscountOW1 || 0) : (searchData.otherDiscountRT1 || 0);
        finalPrice -= discount;
      }
    }
  
    // ===== Giảm giá theo chặng — chỉ áp dụng cho VNA =====
    // RT: cộng dồn giảm chiều đi + chiều về.
    if (isVNA && flightResult) {
      const outbound = flightResult['chiều_đi'];
      if (outbound?.nơi_đi && outbound?.nơi_đến) {
        finalPrice -= getRouteDiscount('VNA', outbound.nơi_đi, outbound.nơi_đến);
      }
      if (searchData.tripType === 'RT') {
        const inbound = flightResult['chiều_về'];
        if (inbound?.nơi_đi && inbound?.nơi_đến) {
          finalPrice -= getRouteDiscount('VNA', inbound.nơi_đi, inbound.nơi_đến);
        }
      }
    }

    return finalPrice;
  };

  const formatDate = (dateStr: string) => {
    const [day, month] = dateStr.split('/');
    return `${day}/${month}`;
  };

  const formatFlightTime = (timeStr: string) => {
    if (!timeStr.includes(':')) {
      const totalMinutes = parseInt(timeStr);
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
    }
    return timeStr;
  };

  const getTicketTypeDisplay = (loaiVe: string, isVJ: boolean) => {
    if (!isVJ) {
      return loaiVe; // Return actual ticket class for VNA
    }
    // For VietJet, keep existing logic
    switch (loaiVe) {
      case VJ_ECO0:
        return VJ_ECO0_LABEL;
      case 'ECO':
        return 'ECO';
      case 'L':
      case 'T':
      case 'H':
        return 'ECO';
      default:
        return loaiVe === 'ECO' ? 'ECO' : 'DELUXE';
    }
  };

  const getTicketClassSummary = (result: FlightResult) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return '';
    
    const isVJ = outbound.hãng === 'VJ';
    const outboundClass = getTicketTypeDisplay(outbound.loại_vé, isVJ);
    
    if (inbound) {
      const inboundClass = getTicketTypeDisplay(inbound.loại_vé, isVJ);
      return `Khứ hồi: ${outboundClass}-${inboundClass}`;
    } else {
      return `Một chiều: ${outboundClass}`;
    }
  };

  const getFlightTypeLabel = (result: FlightResult) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return '';
    
    const isDirectOutbound = outbound.số_điểm_dừng === '0';
    const isDirectInbound = !inbound || inbound.số_điểm_dừng === '0';
    
    // For round trip
    if (inbound) {
      if (isDirectOutbound && isDirectInbound) {
        return 'Bay thẳng';
      } else {
        return 'Nối chuyến';
      }
    } else {
      // For one way
      return isDirectOutbound ? 'Bay thẳng' : 'Nối chuyến';
    }
  };

  const isDirectFlight = (result: FlightResult) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return false;
    
    const isDirectOutbound = outbound.số_điểm_dừng === '0';
    const isDirectInbound = !inbound || inbound.số_điểm_dừng === '0';
    
    return isDirectOutbound && isDirectInbound;
  };

  const isConnectingFlight = (result: FlightResult) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return false;
    
    const hasConnectingOutbound = Number(outbound.số_điểm_dừng) > 0;
    const hasConnectingInbound = inbound && Number(inbound.số_điểm_dừng) > 0;
    
    return hasConnectingOutbound || hasConnectingInbound;
  };

  const renderFlightPath = (leg: FlightLeg | VNAFlightLeg) => {
    if ('segments' in leg && leg.segments?.length) return [leg.segments[0].nơi_đi, ...leg.segments.map((segment) => segment.nơi_đến)].join(' → ');
    if (leg.số_điểm_dừng === '0') {
      return `${leg.nơi_đi} → ${leg.nơi_đến}`;
    } else if (leg.số_điểm_dừng === '1') {
      return `${leg.nơi_đi} → ${leg.điểm_dừng_1} → ${leg.nơi_đến}`;
    }
    return `${leg.nơi_đi} → ${leg.nơi_đến}`;
  };

  const renderDetailedFlightSegments = (leg: FlightLeg | VNAFlightLeg) => {
    if ('segments' in leg && leg.segments?.length) {
      const segments = leg.segments;
      return <div className="text-sm text-muted-foreground space-y-1">
        {segments.map((segment, i) => {
          const next = segments[i + 1];
          const wait = next ? connectionWait(segment, next) : '';
          return <div key={i}>
            <div>Chặng {i + 1}: {segment.nơi_đi} → {segment.nơi_đến} · {segment.số_hiệu_máy_bay} · Hạng {segment.loại_vé}</div>
            <div>{segment.giờ_cất_cánh} ngày {segment.ngày_cất_cánh} → {segment.giờ_hạ_cánh} ngày {segment.ngày_hạ_cánh}</div>
            <div>Thời gian bay: {formatFlightTime(segment.thời_gian_bay)}{wait && <span className="text-destructive"> · Chờ nối chuyến: {wait}</span>}</div>
          </div>;
        })}
      </div>;
    }
    if (leg.số_điểm_dừng === '0') {
      return (
        <div className="text-sm text-blue-700">
          <div>{leg.nơi_đi} → {leg.nơi_đến}: {leg.giờ_cất_cánh} ngày {formatDate(leg.ngày_cất_cánh)}</div>
        </div>
      );
    } else if (leg.số_điểm_dừng === '1') {
      return (
        <div className="text-sm text-blue-700 space-y-1">
          <div>Chặng 1: {leg.nơi_đi} → {leg.điểm_dừng_1}: {leg.giờ_cất_cánh} ngày {formatDate(leg.ngày_cất_cánh)} (<span className="text-red-500">chờ {leg.thời_gian_chờ}</span>)</div>
          <div>Chặng 2: {leg.điểm_dừng_1} → {leg.nơi_đến}: {leg.giờ_hạ_cánh} ngày {formatDate(leg.ngày_hạ_cánh)}</div>
        </div>
      );
    }
    return null;
  };

  const generateCopyTemplate = (
    result: FlightResult,
    priceOverride?: number,
    studentOverride?: number
  ) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return '';

    const isVNA = outbound.hãng === 'VNA';
    const isVJ = outbound.hãng === 'VJ';
    const hang = outbound.hãng
    const finalPrice = priceOverride ?? calculateFinalPrice(result['thông_tin_chung'].giá_vé, result);
    const baggageType = result['thông_tin_chung'].hành_lý_vna;
    
    const lines: string[] = [];
    const airlineConfig: Record<
      string,
      {
        name: string;
        carryOn: string;
        checked?: string;
      }
    > = {
      '7C': { name: 'Jeju Air', carryOn: '10kg', checked: '15kg' },
      'YP': { name: 'Premia Air', carryOn: '10kg', checked: '23kg' },
      'LJ': { name: 'Jin Air', carryOn: '10kg', checked: '15kg' },
      'TW': { name: 'Tway Air', carryOn: '10kg' }, // ký gửi ko cố định
      'KE': { name: 'Korean Air', carryOn: '10kg', checked: '23kg' },
      'OZ': { name: 'Asiana Airlines', carryOn: '10kg', checked: '23kg' },
      'RS': { name: 'Air Seoul', carryOn: '10kg', checked: '15kg' },
      'BX': { name: 'Air Busan', carryOn: '10kg', checked: '15kg' },
      'WE': { name: 'Parata Air', carryOn: '10kg', checked: '30kg' },
    };
    // For connecting flights, show all segments with proper times
    if (result.vnaItinerary) {
      for (const segment of [...result.vnaItinerary.chiều_đi, ...(result.vnaItinerary.chiều_về ?? [])]) {
        lines.push(`${formatDate(segment.ngày_cất_cánh)} ${segment.giờ_cất_cánh}(${segment.nơi_đi}) → ${formatDate(segment.ngày_hạ_cánh)} ${segment.giờ_hạ_cánh}(${segment.nơi_đến})`);
      }
    } else if (outbound.số_điểm_dừng === '1') {
      lines.push(`${outbound.nơi_đi}-${outbound.điểm_dừng_1} ${outbound.giờ_cất_cánh} ngày ${formatDate(outbound.ngày_cất_cánh)}`);
      lines.push(`${outbound.điểm_dừng_1}-${outbound.nơi_đến} ${outbound.giờ_hạ_cánh} ngày ${formatDate(outbound.ngày_hạ_cánh)}`);
      
      if (inbound && inbound.số_điểm_dừng === '1') {
        lines.push(`${inbound.nơi_đi}-${inbound.điểm_dừng_1} ${inbound.giờ_cất_cánh} ngày ${formatDate(inbound.ngày_cất_cánh)}`);
        lines.push(`${inbound.điểm_dừng_1}-${inbound.nơi_đến} ${inbound.giờ_hạ_cánh} ngày ${formatDate(inbound.ngày_hạ_cánh)}`);
      }
    } else {
      lines.push(`${outbound.nơi_đi}-${outbound.nơi_đến} ${outbound.giờ_cất_cánh} ngày ${formatDate(outbound.ngày_cất_cánh)}`);
      
      if (inbound) {
        lines.push(`${inbound.nơi_đi}-${inbound.nơi_đến} ${inbound.giờ_cất_cánh} ngày ${formatDate(inbound.ngày_cất_cánh)}`);
      }
    }
    
    // Airline specific baggage info
    if (isVNA && (baggageType === 'VFR' || baggageType === 'STU')) {
      const isStudent = baggageType === 'STU' || studentOverride != null;

      lines.push(
        isStudent
          ? `VNairlines DHS 10kg xách tay, 46kg ký gửi, giá vé = ${formatPriceForCopy(finalPrice)}w`
          : `VNairlines 10kg xách tay, 46kg ký gửi, giá vé = ${formatPriceForCopy(finalPrice)}w`
      );
    } else if (isVNA && baggageType === 'ADT') {
      lines.push(
        `VNairlines 10kg xách tay, 23kg ký gửi, giá vé = ${formatPriceForCopy(finalPrice)}w`
      );
    

    
    } else if (isVJ) {
      lines.push(`Vietjet 7kg xách tay, ${getVjBaggageText(result)}, giá vé = ${formatPriceForCopy(finalPrice)}w`);
    } else if (hang === 'YP') {
      lines.push(`${getPremiaBaggageLabel(baggageType)}, giá vé = ${formatPriceForCopy(finalPrice)}w`);
    } else {
      const airline = airlineConfig[hang];
    
      if (airline) {
        const checkedText = airline.checked
          ? `, ${airline.checked} ký gửi`
          : ', ký gửi tuỳ gói';
    
        lines.push(
          `${airline.name} ${airline.carryOn} xách tay${checkedText}, giá vé = ${formatPriceForCopy(finalPrice)}w`
        );
      } else {
        // hãng lạ chưa khai báo
        lines.push(
          `${hang} 10kg xách tay, giá vé = ${formatPriceForCopy(finalPrice)}w`
        );
      }
    }
    
    return lines.join('\n');
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã copy thông tin chuyến bay');
    } catch (error) {
      toast.error('Không thể copy, vui lòng thử lại');
    }
  };

  const handleBooking = (result: FlightResult) => {
    console.log('Selected flight for booking:', result);
    setSelectedFlight(result);
    setBookingModalOpen(true);
  };

  const handleVNABooking = (result: FlightResult) => {
    console.log('Selected VNA flight for booking:', result);
    setSelectedFlight(structuredClone(result));
    setVnaBookingModalOpen(true);
  };

  const formatDateForVNA = (dateStr: string) => {
    // Convert "17/04/2026" to "17APR"
    const [day, month] = dateStr.split('/');
    const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const monthIndex = parseInt(month) - 1;
    return `${day}${monthNames[monthIndex]}`;
  };

  const renderFlightCard = (result: FlightResult, index: number, flightNumber: number, isTopBanner = false) => {
    const outbound = result['chiều đi'] || result['chiều_đi'];
    const inbound = result['chiều về'] || result['chiều_về'];
    
    if (!outbound) return null;

    const isVNA = outbound.hãng === 'VNA';
    const isVJ = outbound.hãng === 'VJ';
    const isEco0 = isVJ && hasEco0(result);
    const isOtherAirline = outbound.hãng !== 'VNA' && outbound.hãng !== 'VJ';
    const freebag = (result as any).freebag as { 'chiều_đi'?: boolean; 'chiều_về'?: boolean } | undefined;
    const vjFreeOut = isVJ && outbound.loại_vé === 'ECO' && !!freebag?.['chiều_đi'];
    const vjFreeIn = isVJ && !!inbound && inbound.loại_vé === 'ECO' && !!freebag?.['chiều_về'];
    const freebagLabel = vjFreeOut && vjFreeIn
      ? 'Free 20kg 2 chiều'
      : vjFreeOut
        ? 'Free 20kg chiều đi'
        : vjFreeIn
          ? 'Free 20kg chiều về'
          : '';
    const studentOverride = studentPriceMap.get(result);
    const baseFinalPrice = calculateFinalPrice(result['thông_tin_chung'].giá_vé, result);
    const finalPrice = studentOverride ?? baseFinalPrice;
    const copyTemplate = generateCopyTemplate(result, finalPrice, studentOverride);
    const ticketClassSummary = getTicketClassSummary(result);
    const flightTypeLabel = getFlightTypeLabel(result);
    const isDirect = isDirectFlight(result);
    const isConnecting = isConnectingFlight(result);
    const baggageType = result['thông_tin_chung'].hành_lý_vna;
    const premiaStatus = String(
      (result as any)['trạng_thái'] ?? (result as any)['thông_tin_chung']?.['trạng_thái'] ?? ''
    ).trim().toLowerCase();
    const premiaNote = outbound.hãng === 'YP' && premiaStatus === 'adjacent' ? 'Vé hãng Premia tham khảo' : '';
    
    // Only show copy template for direct flights - HIDE for connecting flights
    const shouldShowCopyTemplate = (isDirect && !isConnecting) || !!result.vnaItinerary;

    const ruleEffects = computeRuleEffects(result);
    if (ruleEffects?.hidden) return null;
    const ruleNoteLine = ruleEffects ? formatNotesLine(ruleEffects.notes) : '';
    const ruleWarningLine = ruleEffects ? formatNotesLine(ruleEffects.warnings) : '';

    // Determine text color based on baggage type
    const getCopyTextColor = () => {
      if (!isVJ && baggageType === 'ADT') {
        return 'text-red-600'; // Red for ADT
      }
      return 'text-black'; // Black for others
    };

    return (
      <div
        key={index}
        className={`
          relative ${isEco0 ? 'bg-gray-200' : 'bg-white'} rounded-lg shadow-md overflow-hidden border
          ${isTopBanner ? 'h-full flex flex-col' : 'mb-2'}
          ${isOtherAirline ? 'border-2 border-yellow-500 shadow-yellow-200' : 'border-gray-200'}
        `}
      >
        {premiaNote && (
          <div className="pointer-events-none absolute top-0 right-0 z-20 h-24 w-24 overflow-hidden">
            <div className="absolute top-[18px] right-[-42px] w-[150px] rotate-45 bg-gradient-to-r from-red-600 to-rose-500 text-white text-[9px] font-bold text-center leading-tight py-1 shadow-lg">
              Vé Premia
              <br />
              tham khảo
            </div>
          </div>
        )}
        {freebagLabel && (
          <div className="absolute top-1 right-1 z-10 px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-green-600 text-white text-[10px] font-bold shadow-md border border-emerald-300">
            🧳 {freebagLabel}
          </div>
        )}

        {isVNA && (
          <div className="absolute top-1 right-1 z-10 flex items-center gap-1">
            {canSearchStudentFares && onSearchStudentFares && (
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={onSearchStudentFares}
                disabled={isLoading}
                title="Check giá học sinh"
                aria-label="Check giá học sinh"
                className="h-6 w-6 rounded-full border border-input shadow-sm [&_svg]:size-3"
              >
                <GraduationCap />
              </Button>
            )}
            <button
              onClick={() => {
                setChangeTicketFlight(result);
                setChangeTicketOpen(true);
              }}
              title="Đổi vé"
              aria-label="Đổi vé"
              className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-amber-500 hover:bg-amber-600 text-white shadow-md border border-amber-300 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        )}
        {isVJ && (
          <div className={`absolute top-1 ${freebagLabel ? 'left-1' : 'right-1'} z-10 flex items-center gap-1`}>
            <button
              onClick={() => {
                setChangeVJFlight(result);
                setChangeVJOpen(true);
              }}
              title="Đổi vé"
              aria-label="Đổi vé"
              className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white shadow-md border border-rose-300 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        )}
        <div className="p-2 flex-1 flex flex-col">
          {/* Flight Info Section - More compact */}
          <div className="space-y-1 mb-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-gray-700">
                Khung giờ {flightNumber}:
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className={`px-1.5 py-0.5 rounded text-xs font-medium text-white ${isVNA ? 'bg-blue-500' : 'bg-red-500'}`}>
                  {outbound.hãng}
                </span>
                <div className="text-base font-bold text-gray-800">
                  {formatPriceForDisplay(finalPrice)} KRW
                </div>
                {studentOverride != null && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200">
                    Giá HS
                  </span>
                )}
              </div>
            </div>
            <div className="text-xs text-gray-600 font-medium leading-tight">
              {ticketClassSummary} - <span className={`${
                isDirect 
                  ? 'text-blue-600 font-bold text-sm' 
                  : 'text-red-600 font-bold text-sm underline'
              }`}>
                {flightTypeLabel}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center text-xs text-gray-600">
                <Users className="w-3 h-3 mr-1" />
                Còn {result['thông_tin_chung'].số_ghế_còn} ghế
                <button
                  onClick={() => toggleDetails(index)}
                  className="flex items-center text-xs text-blue-600 hover:text-blue-800 ml-2"
                >
                  <ChevronDown className={`w-3 h-3 mr-1 transition-transform ${expandedDetails[index] ? 'rotate-180' : ''}`} />
                  Chi tiết
                </button>
              </div>
            </div>
            {expandedDetails[index] && (
              <div className="text-xs text-gray-600 space-y-0.5 mt-1 p-1.5 bg-gray-50 rounded">
                {result.vnaItinerary && <div className="space-y-2"><div>Chiều đi:{renderDetailedFlightSegments(outbound)}</div>{inbound && <div>Chiều về:{renderDetailedFlightSegments(inbound)}</div>}</div>}
                <div>Giá gốc: {formatPriceForDisplay(parseInt(result['thông_tin_chung'].giá_vé_gốc))} KRW</div>
                <div>Phí nhiên liệu: {formatPriceForDisplay(parseInt(result['thông_tin_chung'].phí_nhiên_liệu))} KRW</div>
                {searchData && (
                  <div>Phí xuất vé: {formatPriceForDisplay(searchData.tripType === 'OW' ? searchData.oneWayFee : (outbound.hãng === 'VNA' ? searchData.roundTripFeeVNA : searchData.roundTripFeeVietjet))} KRW</div>
                )}
              </div>
            )}
          </div>

          {/* Show "Hành trình bay chi tiết" for ALL connecting flights */}
          {isConnecting && (
            <div className="mb-2">
              <button
                onClick={() => toggleItinerary(index)}
                className="flex items-center text-xs font-semibold text-blue-800 hover:text-blue-600 mb-1"
              >
                <ChevronDown className={`w-4 h-4 mr-1 transition-transform ${expandedItinerary[index] ? 'rotate-180' : ''}`} />
                Hành trình bay chi tiết
              </button>
              {expandedItinerary[index] && (
                <div className="bg-blue-50 p-2 rounded text-xs">
                  <div className="space-y-1 text-blue-700">
                    <div>
                      <div className="font-medium">Chiều đi:</div>
                      {renderDetailedFlightSegments(outbound)}
                    </div>
                    {inbound && (
                      <div>
                        <div className="font-medium">Chiều về:</div>
                        {renderDetailedFlightSegments(inbound)}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* For flights that don't show copy template, show basic flight info */}
          {!shouldShowCopyTemplate && !isConnecting && (
            <div className="mb-2">
              <div className="bg-gray-50 p-2 rounded text-xs">
                <div className="font-semibold text-gray-800 mb-1">Thông tin chuyến bay:</div>
                <div className="space-y-0.5 text-gray-700">
                  <div>Hành trình: {renderFlightPath(outbound)}</div>
                  {inbound && (
                    <div>Chiều về: {renderFlightPath(inbound)}</div>
                  )}
                  <div>Loại vé: {isEco0 ? ticketClassSummary : outbound.loại_vé}</div>
                  <div>Giá vé: {formatPriceForDisplay(finalPrice)} KRW</div>
                </div>
              </div>
            </div>
          )}

          {/* Copy Template Section - Only for direct flights */}
          {shouldShowCopyTemplate && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <h5 className="text-xs font-medium text-gray-700">Thông tin gửi khách</h5>
                <button
                  onClick={() => copyToClipboard(
                    [copyTemplate, ruleNoteLine, premiaNote].filter(Boolean).join('\n')
                  )}
                  className="flex items-center space-x-1 bg-blue-50 text-blue-600 px-2 py-1 rounded text-xs hover:bg-blue-100 transition-colors"
                >
                  <Copy className="w-3 h-3" />
                  <span className="text-xs font-medium">Copy</span>
                </button>
              </div>
              <div className={`bg-gray-50 p-2 rounded font-sans font-medium whitespace-pre-line min-h-[60px] text-xl ${getCopyTextColor()}`}>
                {isEco0
                  ? copyTemplate.split(VJ_NO_BAGGAGE_TEXT).map((part, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && <span className="text-red-600 font-bold">{VJ_NO_BAGGAGE_TEXT}</span>}
                        {part}
                      </React.Fragment>
                    ))
                  : copyTemplate}
                {ruleNoteLine && (
                  <div className="text-red-600 font-bold text-base mt-1">{ruleNoteLine}</div>
                )}
                {premiaNote && (
                  <div className="text-red-600 font-bold text-base mt-1">{premiaNote}</div>
                )}
              </div>
            </div>
          )}

          {!shouldShowCopyTemplate && premiaNote && (
            <div className="mt-2 text-red-600 font-bold text-sm">{premiaNote}</div>
          )}

          {(ruleWarningLine || (!shouldShowCopyTemplate && ruleNoteLine)) && (
            <div className="mt-2 space-y-1">
              {!shouldShowCopyTemplate && ruleNoteLine && (
                <div className="text-red-600 font-bold text-sm">{ruleNoteLine}</div>
              )}
              {ruleWarningLine && (
                <div className="text-amber-700 font-semibold text-sm">⚠ {ruleWarningLine}</div>
              )}
            </div>
          )}

          {/* Booking Button - Only for VietJet flights */}
          {!isVNA && outbound.hãng !== 'YP' && (
            <div className="mt-auto pt-2 flex justify-end">
              <button
                onClick={() => handleBooking(result)}
                className="flex items-center space-x-1 bg-green-500 hover:bg-green-600 text-white px-2 py-1 rounded text-xs transition-colors"
              >
                <span className="text-xs font-medium">Giữ Vé</span>
              </button>
            </div>
          )}

          {/* Booking Button - For VNA flights */}
          {isVNA && (
            <div className="mt-auto pt-2 flex justify-end gap-2">
              <button
                onClick={() => handleVNABooking(result)}
                className="flex items-center space-x-1 bg-blue-500 hover:bg-blue-600 text-white px-2 py-1 rounded text-xs transition-colors"
              >
                <span className="text-xs font-medium">Giữ Vé</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderLoadingSpinner = () => (
    <div className="flex items-center justify-center py-6">
      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
    </div>
  );

  const renderNoFlightsMessage = (airline: string) => {
    if (airline === 'VietJet' && vietjetDomesticError) {
      return (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
          <p className="font-bold text-red-600 text-lg">
            VIETJET CHƯA CẬP NHẬT CÁC CHUYẾN BAY NỘI ĐỊA
          </p>
        </div>
      );
    }
    
    return (
      <div className="bg-gray-50 rounded-lg p-4 text-center">
        <p className="font-bold text-red-600 text-lg">
          {airline === 'VietJet' ? 'KHÔNG CÓ CHUYẾN BAY VIETJET' : 'KHÔNG CÓ CHUYẾN BAY VIETNAMAIRLINES'}
        </p>
      </div>
    );
  };

  if (isLoading && vjetResults.length === 0 && vnaResults.length === 0) {
    return (
      <div className="bg-white rounded-2xl shadow-xl p-6">
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
          <span className="ml-3 text-base text-gray-600">Đang tìm kiếm chuyến bay...</span>
        </div>
      </div>
    );
  }

  if (!hasSearched) {
    return (
      <div className="bg-white rounded-2xl shadow-xl p-6">
        <div className="text-center py-8">
          <p className="text-base text-gray-600">Nhập thông tin tìm kiếm để bắt đầu</p>
        </div>
      </div>
    );
  }

  // Filter results based on selected filters - NO SORTING, just filtering
  const getFilteredVjetResults = () => {
    // If there's a domestic error, don't show any Vietjet results
    if (vietjetDomesticError) return [];
    
    // VietJet is not affected by flight type filter - always show all
    if (selectedAirline === 'VNA') return [];
    if (selectedAirline === 'all' || selectedAirline === 'VJ') return placeEco0Last(vjetResults);
    return [];
  };

  const getFilteredVnaResults = () => {
    if (selectedAirline === 'VJ') return [];
    
    // Filter to only include VNA flights (exclude Other airlines like 7C, OZ, etc.)
    let filtered = vnaResults.filter(result => {
      const outbound = result['chiều_đi'];
      return outbound?.hãng === 'VNA';
    });
    
    // Apply flight type filter only to VNA
    if (selectedFlightType !== 'all') {
      filtered = filtered.filter(result => {
        const outbound = result['chiều_đi'];
        const inbound = result['chiều_về'];
        
        const isDirectOutbound = outbound && outbound.số_điểm_dừng === '0';
        const isDirectInbound = !inbound || inbound.số_điểm_dừng === '0';
        const isDirect = isDirectOutbound && isDirectInbound;
        
        if (selectedFlightType === 'direct' && !isDirect) return false;
        if (selectedFlightType === 'connecting' && isDirect) return false;
        
        return true;
      });
    }
    
    // SORTING for VNA: Bay thẳng first, then VFR, then ADT, then others by price
    filtered = filtered.sort((a, b) => {
      const aOutbound = a['chiều_đi'];
      const bOutbound = b['chiều_đi'];
      const aInbound = a['chiều_về'];
      const bInbound = b['chiều_về'];
      
      // Check if direct flight
      const aIsDirectOutbound = aOutbound && aOutbound.số_điểm_dừng === '0';
      const aIsDirectInbound = !aInbound || aInbound.số_điểm_dừng === '0';
      const aIsDirect = aIsDirectOutbound && aIsDirectInbound;
      
      const bIsDirectOutbound = bOutbound && bOutbound.số_điểm_dừng === '0';
      const bIsDirectInbound = !bInbound || bInbound.số_điểm_dừng === '0';
      const bIsDirect = bIsDirectOutbound && bIsDirectInbound;
      
      // 1. Bay thẳng lên trước
      if (aIsDirect && !bIsDirect) return -1;
      if (!aIsDirect && bIsDirect) return 1;
      
      // 2. Sắp xếp theo loại hành lý: VFR trước, ADT sau, các loại khác cuối
      const aBaggageType = a['thông_tin_chung'].hành_lý_vna;
      const bBaggageType = b['thông_tin_chung'].hành_lý_vna;
      
      const getBaggagePriority = (type: string) => {
        if (type === 'VFR' || type === 'STU') return 1; // VFR/STU (46kg) first
        if (type === 'ADT') return 2; // ADT (23kg) second
        return 3; // Others last
      };
      
      const aPriority = getBaggagePriority(aBaggageType);
      const bPriority = getBaggagePriority(bBaggageType);
      
      if (aPriority !== bPriority) {
        return aPriority - bPriority;
      }
      
      // 3. Sắp xếp theo giá vé tăng dần
      const aPrice = parseInt(a['thông_tin_chung'].giá_vé);
      const bPrice = parseInt(b['thông_tin_chung'].giá_vé);
      
      return aPrice - bPrice;
    });
    
    if (selectedAirline === 'all' || selectedAirline === 'VNA') return filtered;
    return [];
  };

  // Get Other Airlines (not VJ and not VNA)
  const getOtherAirlinesResults = () => {
    return vnaResults.filter(result => {
      const outbound = result['chiều_đi'];
      const hang = outbound?.hãng;
      return hang && hang !== 'VNA' && hang !== 'VJ' && hang !== 'YP';
    }).sort((a, b) => {
      const aPrice = parseInt(a['thông_tin_chung'].giá_vé);
      const bPrice = parseInt(b['thông_tin_chung'].giá_vé);
      return aPrice - bPrice;
    });
  };

  // Get cheapest Other airline flight
  const getCheapestOtherFlight = () => {
    const otherFlights = getOtherAirlinesResults();
    if (otherFlights.length === 0) return null;
    return otherFlights[0]; // Already sorted by price
  };

  const premiaFlights = [...premiaResults].sort(
    (a, b) => parseInt(a['thông_tin_chung'].giá_vé) - parseInt(b['thông_tin_chung'].giá_vé),
  );

  const otherAirlinesFlights = getOtherAirlinesResults();
  const cheapestOtherFlight = getCheapestOtherFlight();

  const filteredVjetResults = getFilteredVjetResults();
  const filteredVnaResults = getFilteredVnaResults();
  const totalResults = filteredVjetResults.length + filteredVnaResults.length;

  // Check for VNA direct flights for special handling (only VNA, exclude other airlines)
  const getVNADirectFlights = () => {
    if (selectedAirline === 'VJ') return [];
    
    return vnaResults.filter(result => {
      const outbound = result['chiều_đi'];
      const inbound = result['chiều_về'];
      
      // Only VNA flights
      if (outbound?.hãng !== 'VNA') return false;
      
      const isDirectOutbound = outbound && outbound.số_điểm_dừng === '0';
      const isDirectInbound = !inbound || inbound.số_điểm_dừng === '0';
      return isDirectOutbound && isDirectInbound;
    });
  };

  const getVNAConnectingFlights = () => {
    if (selectedAirline === 'VJ') return [];
    
    let connecting = vnaResults.filter(result => {
      const outbound = result['chiều_đi'];
      const inbound = result['chiều_về'];
      
      // Only VNA flights
      if (outbound?.hãng !== 'VNA') return false;
      
      const isDirectOutbound = outbound && outbound.số_điểm_dừng === '0';
      const isDirectInbound = !inbound || inbound.số_điểm_dừng === '0';
      const isDirect = isDirectOutbound && isDirectInbound;
      return !isDirect;
    });

    // Sort connecting flights the same way as regular VNA flights
    return connecting.sort((a, b) => {
      const aBaggageType = a['thông_tin_chung'].hành_lý_vna;
      const bBaggageType = b['thông_tin_chung'].hành_lý_vna;
      
      const getBaggagePriority = (type: string) => {
        if (type === 'VFR' || type === 'STU') return 1;
        if (type === 'ADT') return 2;
        return 3;
      };
      
      const aPriority = getBaggagePriority(aBaggageType);
      const bPriority = getBaggagePriority(bBaggageType);
      
      if (aPriority !== bPriority) {
        return aPriority - bPriority;
      }
      
      const aPrice = parseInt(a['thông_tin_chung'].giá_vé);
      const bPrice = parseInt(b['thông_tin_chung'].giá_vé);
      
      return aPrice - bPrice;
    });
  };

  const vnaDirectFlights = getVNADirectFlights();
  const vnaConnectingFlights = getVNAConnectingFlights();

  if (totalResults === 0 && premiaFlights.length === 0 && sunpqResults.length === 0 && !isLoading && (apiStatus.vj !== 'pending' || apiStatus.vna !== 'pending')) {
    return (
      <div className="bg-white rounded-2xl shadow-xl p-6">
        <div className="text-center py-8">
          <p className="text-base text-gray-600">Không tìm thấy chuyến bay nào</p>
          {searchMessages.length > 0 && (
            <div className="mt-3 space-y-2">
              {searchMessages.map((message, index) => (
                <p key={index} className="text-red-600 font-medium">{message}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Show in columns when "all" is selected, otherwise show single column
  if (selectedAirline === 'all') {
    return (
      <div>
        <h3 className="text-xl font-bold text-gray-800 mb-4">
          Kết quả tìm kiếm ({totalResults} chuyến bay)
        </h3>
        
        {/* OTHER + SUNPQ + PREMIA banner row */}
        {(cheapestOtherFlight || sunpqResults.length > 0 || premiaFlights.length > 0) && (
          <div className="mb-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {cheapestOtherFlight && (
              <div className="h-full flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-yellow-500 text-white px-2 py-1 rounded text-sm font-bold">OTHER</span>
                    <h4 className="text-base font-semibold text-yellow-700">
                      Giá rẻ nhất hãng khác: {AIRLINE_NAMES[(cheapestOtherFlight['chiều_đi'] as VNAFlightLeg)?.hãng] || (cheapestOtherFlight['chiều_đi'] as VNAFlightLeg)?.hãng}
                    </h4>
                  </div>
                  {otherAirlinesFlights.length > 1 && (
                    <button
                      onClick={() => setOtherAirlinesModalOpen(true)}
                      className="text-xs font-medium text-yellow-700 bg-yellow-100 hover:bg-yellow-200 px-2 py-1 rounded border border-yellow-300"
                    >
                      Xem thêm {otherAirlinesFlights.length - 1} vé →
                    </button>
                  )}
                </div>
                <div className="flex-1">{renderFlightCard(cheapestOtherFlight, 900000, 1, true)}</div>
              </div>
            )}
          {sunpqResults.length > 0 && (() => {
              const preferred = getPreferredSunPQTrip(sunpqResults);
              return (
                <div className="h-full flex flex-col">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="bg-orange-500 text-white px-2 py-1 rounded text-sm font-bold">SUNPQ</span>
                      <h4 className="text-base font-semibold text-orange-700">Vé SunPQ</h4>
                    </div>
                    {sunpqResults.length > 1 && (
                      <button
                        onClick={() => setSunpqModalOpen(true)}
                        className="text-xs font-medium text-orange-700 bg-orange-100 hover:bg-orange-200 px-2 py-1 rounded border border-orange-300"
                      >
                        Xem thêm {sunpqResults.length - 1} vé →
                      </button>
                    )}
                  </div>
                  <div className="flex-1">
                    {preferred && (
                      <SunPQFlightCard
                        trip={preferred}
                        searchData={searchData as any}
                        onBook={() => setSunpqModalOpen(true)}
                        onChange={() => setSunChangeTrip(preferred)}
                      />
                    )}
                  </div>
                </div>
              );
            })()}
            {premiaFlights.length > 0 && (
              <div className="h-full flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-purple-600 text-white px-2 py-1 rounded text-sm font-bold">PREMIA</span>
                    <h4 className="text-base font-semibold text-purple-700">Vé Premia (YP)</h4>
                  </div>
                  {premiaFlights.length > 1 && (
                    <button
                      onClick={() => setPremiaExpanded((v) => !v)}
                      className="text-xs font-medium text-purple-700 bg-purple-100 hover:bg-purple-200 px-2 py-1 rounded border border-purple-300"
                    >
                      {premiaExpanded ? 'Thu gọn' : `Xem thêm ${premiaFlights.length - 1} vé →`}
                    </button>
                  )}
                </div>
                <div className="flex-1">{renderFlightCard(premiaFlights[0], 910000, 1, true)}</div>
              </div>
            )}
            {premiaExpanded && premiaFlights.length > 1 &&
              premiaFlights.slice(1).map((f, i) => (
                <div key={`premia-${i}`} className="h-full flex flex-col">
                  {/* Spacer khớp chiều cao tiêu đề để viền khung thẳng hàng với vé gốc */}
                  <div className="flex items-center justify-between mb-2 invisible" aria-hidden="true">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-1 rounded text-sm font-bold">PREMIA</span>
                      <h4 className="text-base font-semibold">Vé Premia (YP)</h4>
                    </div>
                    <button className="text-xs font-medium px-2 py-1 rounded border">Thu gọn</button>
                  </div>
                  <div className="flex-1">{renderFlightCard(f, 910001 + i, i + 2, true)}</div>
                </div>
              ))}

          </div>
        )}


        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* VietJet Column */}
          <div>
            <div className="flex items-center mb-3">
              <span className="bg-red-500 text-white px-2 py-1 rounded text-sm font-semibold mr-2">VJ</span>
              <h4 className="text-base font-semibold text-red-500">Vietjet ({filteredVjetResults.length})</h4>
            </div>
            <div className="space-y-3">
              {filteredVjetResults.length > 0 ? (
                filteredVjetResults.map((result, index) => renderFlightCard(result, index, index + 1))
              ) : apiStatus.vj === 'pending' ? (
                renderLoadingSpinner()
              ) : (
                renderNoFlightsMessage('VietJet')
              )}
            </div>
          </div>

          {/* Vietnam Airlines Column */}
          <div>
            <div className="flex items-center mb-3">
              <span className="bg-blue-500 text-white px-2 py-1 rounded text-sm font-semibold mr-2">VNA</span>
              <h4 className="text-base font-semibold text-blue-500">Vietnam Airlines ({filteredVnaResults.length})</h4>
            </div>

            {/* Show red message if no direct flights but have connecting flights */}
            {vnaDirectFlights.length === 0 && vnaConnectingFlights.length > 0 && selectedFlightType === 'all' && (
              <div className="mb-3">
                <p className="text-red-600 font-bold text-lg text-center bg-red-50 p-2 rounded">
                  KHÔNG CÓ CHUYẾN BAY THẲNG, THAM KHẢO GIÁ CHUYẾN BAY NỐI CHUYẾN
                </p>
              </div>
            )}

            <div className="space-y-3">
              {filteredVnaResults.length > 0 ? (
                filteredVnaResults.map((result, index) => renderFlightCard(result, index, index + 1))
              ) : apiStatus.vna === 'pending' ? (
                renderLoadingSpinner()
              ) : (
                renderNoFlightsMessage('Vietnam Airlines')
              )}
            </div>
          </div>
        </div>

        {/* Other Airlines Modal */}
        <OtherAirlinesModal
          isOpen={otherAirlinesModalOpen}
          onClose={() => setOtherAirlinesModalOpen(false)}
          otherFlights={otherAirlinesFlights}
          searchData={searchData}
          onBookingSuccess={onVJBookingSuccess}
        />
        <SunPQModal
          isOpen={sunpqModalOpen}
          onClose={() => setSunpqModalOpen(false)}
          flights={sunpqResults}
          searchData={searchData as any}
          lowerFare={sunpqLowerFare}
        />

        {/* Booking Modal for two-column view */}
        {selectedFlight && (
          <>
            <BookingModal
              isOpen={bookingModalOpen}
              onClose={() => {
                setBookingModalOpen(false);
                setSelectedFlight(null);
              }}
              bookingKey={(selectedFlight['chiều đi'] as FlightLeg)?.BookingKey || (selectedFlight['chiều_đi'] as FlightLeg)?.BookingKey || ''}
              bookingKeyReturn={(selectedFlight['chiều về'] as FlightLeg)?.BookingKey || (selectedFlight['chiều_về'] as FlightLeg)?.BookingKey}
              tripType={searchData?.tripType || 'OW'}
              departureAirport={(selectedFlight['chiều đi'] as FlightLeg)?.nơi_đi || (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đi || ''}
              maxSeats={parseInt(selectedFlight['thông_tin_chung'].số_ghế_còn)}
              onBookingSuccess={onVJBookingSuccess}
              bagAdd={!hasEco0(selectedFlight)}
              heldAirline="VJ"
              heldSegments={buildVJHeldSegments(selectedFlight)}
            />
            
            <VNABookingModal
              selectedItinerary={selectedFlight.vnaItinerary}
              isOpen={vnaBookingModalOpen}
              onClose={() => {
                setVnaBookingModalOpen(false);
                setSelectedFlight(null);
              }}
              flightInfo={{
                dep: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đi || '',
                arr: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đến || '',
                depdate: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.ngày_cất_cánh || '',
                deptime: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.giờ_cất_cánh || '',
                arrdate: (selectedFlight['chiều_về'] as VNAFlightLeg)?.ngày_cất_cánh || undefined,
                arrtime: (selectedFlight['chiều_về'] as VNAFlightLeg)?.giờ_cất_cánh,
                tripType: searchData?.tripType || 'OW'
              }}
              maxSeats={parseInt(selectedFlight['thông_tin_chung'].số_ghế_còn)}
              doiTuong={resolveVnaDoiTuong(searchData?.ptcCode, selectedFlight)}
              onBookingSuccess={onVNABookingSuccess}
            />
          </>
        )}

        <ChangeTicketModal
          isOpen={changeTicketOpen}
          onClose={() => {
            setChangeTicketOpen(false);
            setChangeTicketFlight(null);
          }}
          flight={changeTicketFlight as unknown as { chiều_đi?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; giờ_cất_cánh?: string }; chiều_về?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; giờ_cất_cánh?: string } } | null}
        />

        <ChangeTicketSunModal
          isOpen={!!sunChangeTrip}
          onClose={() => setSunChangeTrip(null)}
          trip={sunChangeTrip}
        />

        <CheckSTUVNAModal
          isOpen={stuModalOpen}
          onClose={() => {
            setStuModalOpen(false);
            setStuFlight(null);
          }}
          flight={stuFlight as any}
          passengerCount={(searchData?.adults || 0) + (searchData?.children || 0) || 1}
          currentPrice={stuFlight ? calculateFinalPrice(stuFlight['thông_tin_chung'].giá_vé, stuFlight) : 0}
          transformPrice={(raw) => {
            if (!stuFlight) return raw;
            const cloned: FlightResult = {
              ...stuFlight,
              thông_tin_chung: {
                ...stuFlight['thông_tin_chung'],
                giá_vé: String(raw),
              },
            };
            return calculateFinalPrice(String(raw), cloned);
          }}
          onApply={(newPrice) => {
            if (!stuFlight) return;
            setStudentPriceMap(prev => {
              const next = new Map(prev);
              next.set(stuFlight, newPrice);
              return next;
            });
          }}
        />

        <ChangeTicketVJModal
          isOpen={changeVJOpen}
          onClose={() => {
            setChangeVJOpen(false);
            setChangeVJFlight(null);
          }}
          flight={changeVJFlight as unknown as { chiều_đi?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; id?: string }; chiều_về?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; id?: string } } | null}
        />
      </div>
    );
  }

  // Single column view for specific airline
  const singleColumnResults = selectedAirline === 'VJ' ? filteredVjetResults : filteredVnaResults;
  
  return (
    <div>
      <h3 className="text-xl font-bold text-gray-800 mb-4">
        Kết quả tìm kiếm ({singleColumnResults.length} chuyến bay)
      </h3>

      {/* OTHER + SUNPQ row for VNA view */}
      {selectedAirline === 'VNA' && (cheapestOtherFlight || sunpqResults.length > 0) && (
        <div className="mb-4 flex flex-col md:flex-row gap-3">
          {cheapestOtherFlight && (
            <div
              onClick={() => setOtherAirlinesModalOpen(true)}
              className="flex-1 p-3 bg-yellow-50 border-2 border-yellow-400 rounded-lg cursor-pointer hover:bg-yellow-100 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <span className="bg-yellow-500 text-white px-2 py-1 rounded text-sm font-bold">OTHER</span>
                  <div>
                    <p className="text-sm font-medium text-gray-700">
                      Giá rẻ nhất hãng khác: <span className="font-bold text-yellow-700">{AIRLINE_NAMES[(cheapestOtherFlight['chiều_đi'] as VNAFlightLeg)?.hãng] || (cheapestOtherFlight['chiều_đi'] as VNAFlightLeg)?.hãng}</span>
                    </p>
                    <p className="text-lg font-bold text-yellow-600">
                      {formatPriceForDisplay(calculateFinalPrice(cheapestOtherFlight['thông_tin_chung'].giá_vé, cheapestOtherFlight))} KRW
                    </p>
                  </div>
                </div>
                <div className="text-yellow-600 flex items-center text-sm font-medium">
                  Xem {otherAirlinesFlights.length} vé →
                </div>
              </div>
            </div>
          )}
          {sunpqResults.length > 0 && (() => {
            const preferred = getPreferredSunPQTrip(sunpqResults);
            if (!preferred) return null;
            const base = getSunPQTripBasePrice(preferred);
            const finalPrice = calculateSunPQFinalPrice(base, searchData?.tripType || 'OW', searchData as any);
            const seats = (preferred.thông_tin_chung as any)?.số_ghế_còn ?? '9';
            return (
              <div
                onClick={() => setSunpqModalOpen(true)}
                className="flex-1 p-3 bg-orange-50 border-2 border-orange-400 rounded-lg cursor-pointer hover:bg-orange-100 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <span className="bg-orange-500 text-white px-2 py-1 rounded text-sm font-bold">SUNPQ</span>
                    <div>
                      <p className="text-sm font-medium text-gray-700">Vé ưu tiên:</p>
                      <p className="text-lg font-bold text-orange-600">{formatPriceForDisplay(finalPrice)} KRW</p>
                      <p className="text-xs text-gray-600">Còn {seats} ghế</p>
                    </div>
                  </div>
                  <div className="text-orange-600 flex items-center text-sm font-medium">
                    Xem {sunpqResults.length} vé SunPQ →
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
      
      {/* Show red message for VNA single column if no direct flights but have connecting flights */}
      {selectedAirline === 'VNA' && vnaDirectFlights.length === 0 && vnaConnectingFlights.length > 0 && selectedFlightType === 'all' && (
        <div className="mb-3">
          <p className="text-red-600 font-bold text-lg text-center bg-red-50 p-2 rounded">
            KHÔNG CÓ CHUYẾN BAY THẲNG, THAM KHẢO GIÁ CHUYẾN BAY NỐI CHUYẾN
          </p>
        </div>
      )}
      
      <div className="space-y-3">
        {singleColumnResults.map((result, index) => renderFlightCard(result, index, index + 1))}
      </div>

      {/* Other Airlines Modal */}
      <OtherAirlinesModal
        isOpen={otherAirlinesModalOpen}
        onClose={() => setOtherAirlinesModalOpen(false)}
        otherFlights={otherAirlinesFlights}
        searchData={searchData}
        onBookingSuccess={onVJBookingSuccess}
      />
      <SunPQModal
        isOpen={sunpqModalOpen}
        onClose={() => setSunpqModalOpen(false)}
        flights={sunpqResults}
        searchData={searchData as any}
        lowerFare={sunpqLowerFare}
      />

      {/* Booking Modals */}
      {selectedFlight && (
        <>
          <BookingModal
            isOpen={bookingModalOpen}
            onClose={() => {
              setBookingModalOpen(false);
              setSelectedFlight(null);
            }}
            bookingKey={(selectedFlight['chiều đi'] as FlightLeg)?.BookingKey || (selectedFlight['chiều_đi'] as FlightLeg)?.BookingKey || ''}
            bookingKeyReturn={(selectedFlight['chiều về'] as FlightLeg)?.BookingKey || (selectedFlight['chiều_về'] as FlightLeg)?.BookingKey}
            tripType={searchData?.tripType || 'OW'}
            departureAirport={(selectedFlight['chiều đi'] as FlightLeg)?.nơi_đi || (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đi || ''}
            maxSeats={parseInt(selectedFlight['thông_tin_chung'].số_ghế_còn)}
            onBookingSuccess={onVJBookingSuccess}
            bagAdd={!hasEco0(selectedFlight)}
            heldAirline="VJ"
            heldSegments={buildVJHeldSegments(selectedFlight)}
          />
          
          <VNABookingModal
            selectedItinerary={selectedFlight.vnaItinerary}
            isOpen={vnaBookingModalOpen}
            onClose={() => {
              setVnaBookingModalOpen(false);
              setSelectedFlight(null);
            }}
            flightInfo={{
              dep: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đi || '',
              arr: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.nơi_đến || '',
              depdate: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.ngày_cất_cánh || '',
              deptime: (selectedFlight['chiều_đi'] as VNAFlightLeg)?.giờ_cất_cánh || '',
              arrdate: (selectedFlight['chiều_về'] as VNAFlightLeg)?.ngày_cất_cánh || undefined,
              arrtime: (selectedFlight['chiều_về'] as VNAFlightLeg)?.giờ_cất_cánh,
              tripType: searchData?.tripType || 'OW'
            }}
            maxSeats={parseInt(selectedFlight['thông_tin_chung'].số_ghế_còn)}
            doiTuong={resolveVnaDoiTuong(searchData?.ptcCode, selectedFlight)}
            onBookingSuccess={onVNABookingSuccess}
          />
        </>
      )}

      <ChangeTicketModal
        isOpen={changeTicketOpen}
        onClose={() => {
          setChangeTicketOpen(false);
          setChangeTicketFlight(null);
        }}
        flight={changeTicketFlight as unknown as { chiều_đi?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; giờ_cất_cánh?: string }; chiều_về?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; giờ_cất_cánh?: string } } | null}
      />

      <ChangeTicketSunModal
        isOpen={!!sunChangeTrip}
        onClose={() => setSunChangeTrip(null)}
        trip={sunChangeTrip}
      />

      <CheckSTUVNAModal
        isOpen={stuModalOpen}
        onClose={() => {
          setStuModalOpen(false);
          setStuFlight(null);
        }}
        flight={stuFlight as any}
        passengerCount={(searchData?.adults || 0) + (searchData?.children || 0) || 1}
        currentPrice={stuFlight ? calculateFinalPrice(stuFlight['thông_tin_chung'].giá_vé, stuFlight) : 0}
        transformPrice={(raw) => {
          if (!stuFlight) return raw;
          const cloned: FlightResult = {
            ...stuFlight,
            thông_tin_chung: {
              ...stuFlight['thông_tin_chung'],
              giá_vé: String(raw),
            },
          };
          return calculateFinalPrice(String(raw), cloned);
        }}
        onApply={(newPrice) => {
          if (!stuFlight) return;
          setStudentPriceMap(prev => {
            const next = new Map(prev);
            next.set(stuFlight, newPrice);
            return next;
          });
        }}
      />

      <ChangeTicketVJModal
        isOpen={changeVJOpen}
        onClose={() => {
          setChangeVJOpen(false);
          setChangeVJFlight(null);
        }}
        flight={changeVJFlight as unknown as { chiều_đi?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; id?: string }; chiều_về?: { nơi_đi?: string; nơi_đến?: string; ngày_cất_cánh?: string; id?: string } } | null}
      />
    </div>
  );
};

export default FlightResults;
