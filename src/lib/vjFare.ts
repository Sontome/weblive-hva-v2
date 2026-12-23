/** Vietjet Eco fare without checked baggage, as returned by /vj/check-ve-v3. */
export const VJ_ECO0 = 'ECO0';
export const VJ_ECO0_LABEL = 'ECO (không hành lý)';
export const VJ_NO_BAGGAGE_TEXT = 'không có hành lý ký gửi';

const getLeg = (trip: any, direction: 'đi' | 'về') => trip?.[`chiều_${direction}`] ?? trip?.[`chiều ${direction}`];

export const isEco0Leg = (leg: any): boolean => leg?.loại_vé === VJ_ECO0;

/** True when any leg of the raw API ticket is ECO0. */
export const hasEco0 = (trip: any): boolean => isEco0Leg(getLeg(trip, 'đi')) || isEco0Leg(getLeg(trip, 'về'));

/** Regular tickets first, ECO0 tickets last; order inside each group is preserved. */
export const placeEco0Last = <T>(trips: T[]): T[] => [
  ...trips.filter((trip) => !hasEco0(trip)),
  ...trips.filter(hasEco0),
];

/** Checked-baggage text for the message sent to customers. */
export const getVjBaggageText = (trip: any): string => {
  if (!hasEco0(trip)) return '20kg ký gửi';
  const inbound = getLeg(trip, 'về');
  const outboundEco0 = isEco0Leg(getLeg(trip, 'đi'));
  if (!inbound || (outboundEco0 && isEco0Leg(inbound))) return VJ_NO_BAGGAGE_TEXT;
  return outboundEco0
    ? `chiều đi ${VJ_NO_BAGGAGE_TEXT}, chiều về 20kg ký gửi`
    : `chiều đi 20kg ký gửi, chiều về ${VJ_NO_BAGGAGE_TEXT}`;
};
