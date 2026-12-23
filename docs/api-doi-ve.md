# API đổi vé: VNA, Vietjet (VJ), Sun PhuQuoc (SUN)

Tài liệu cho lập trình viên cần gọi API đổi vé. Nội dung lấy từ code frontend hiện tại và schema tại `https://apilive.hanvietair.com/openapi.json` (ngày 23/12/2026).

> **Các API này dùng để kiểm tra giá đổi, không phải để chốt đổi vé.** Kết quả là phí tại thời điểm gọi. Việc xác nhận phí và lưu hành trình mới do admin thực hiện riêng.

## 1. Tổng quan

Cả ba hãng đều đi theo ba bước:

1. **Tìm chuyến bay mới** bằng API tìm vé của hãng.
2. **Kiểm tra PNR** để lấy hành trình hiện tại.
3. **Lấy giá đổi** bằng cách gửi chặng cũ và chuyến mới.

| | VNA | VJ | SUN |
|---|---|---|---|
| Tìm chuyến mới | `POST /vna/check-ve-v5` | `POST /vj/check-ve-v3` | `POST /spa/check-ve-v3` |
| Kiểm tra PNR | `POST /pre-change-pnr` | `POST /pre-change-vj-pnr?pnr=` | `POST /spa/checkpnr` |
| Lấy giá đổi | `POST /change-pnr` | `POST /change-vj-pnr` | `POST /spa/change-pnr` |
| Chọn chặng cũ bằng | `seg_del`: chuỗi `"1,2"` | `segdel`: số `1`, `2` hoặc `99` | `old_itinerary`: cả object chặng |
| Chọn chuyến mới bằng | Ngày và giờ bay | Ngày và số hiệu chuyến | `new_itinerary`: cả object chặng |
| Báo thành công | `status === "success"` | `success === true` | `success === true` |

**Quy ước chung**

- Base URL: `https://apilive.hanvietair.com`
- Header: `accept: application/json` và `Content-Type: application/json`. Riêng `/pre-change-vj-pnr` không có body nên không cần `Content-Type`.
- Schema không khai báo xác thực cho các endpoint kiểm tra PNR và lấy giá đổi ở trên.
- PNR gồm 6 ký tự, viết hoa, bỏ khoảng trắng thừa.
- Ngày gửi lên có dạng `YYYY-MM-DD`. API tìm vé trả về `DD/MM/YYYY` nên phải đổi trước khi gửi.
- Sân bay dùng mã IATA, ví dụ `ICN`, `HAN`.

Các PNR, tên khách và số tiền trong ví dụ bên dưới chỉ để minh họa. Response chỉ liệt kê những trường frontend đang dùng, API có thể trả thêm trường khác.

## 2. VNA

### 2.1. Kiểm tra PNR: `POST /pre-change-pnr`

```json
{ "pnr": "ABC123" }
```

Response:

```json
{
  "pnr": "ABC123",
  "seg": [
    { "seg_no": 1, "flight_no": "VN417", "from": "ICN", "to": "HAN", "dep_date": "2027-01-10", "dep_time": "1005", "status": "CONFIRMED" },
    { "seg_no": 2, "flight_no": "VN416", "from": "HAN", "to": "ICN", "dep_date": "2027-01-20", "dep_time": "2335", "status": "CONFIRMED" }
  ]
}
```

- Nếu `seg` rỗng hoặc không có thì coi như không tìm thấy hành trình.
- `status` là `FLOWN` nghĩa là chặng đã bay.
- Dùng `seg_no` để điền `seg_del` ở bước sau.

### 2.2. Lấy giá đổi: `POST /change-pnr`

Ví dụ đổi cả hai chiều:

```json
{
  "pnr": "ABC123",
  "seg_del": "1,2",
  "dep": "ICN",
  "arr": "HAN",
  "depdate": "2027-01-12",
  "deptime": "1005",
  "deptimedone": "1310",
  "arrdate": "2027-01-22",
  "arrtime": "2335",
  "arrtimedone": "0545"
}
```

| Trường | Bắt buộc | Ý nghĩa |
|---|---|---|
| `pnr` | Có | Mã đặt chỗ |
| `seg_del` | Có | Các `seg_no` cần thay, nối bằng dấu phẩy, kiểu chuỗi |
| `dep`, `arr` | Có | Sân bay đi và đến của chuyến mới chiều đi |
| `depdate` | Có | Ngày bay mới |
| `deptime` | Có | Giờ cất cánh `HHMM`, ví dụ `10:05` thành `"1005"` |
| `deptimedone` | Có | Giờ hạ cánh `HHMM` |
| `arrdate`, `arrtime`, `arrtimedone` | Khi khứ hồi | Ngày bay, giờ cất cánh, giờ hạ cánh của **chiều về** |

- `arrdate` là ngày bay chiều về, không phải ngày hạ cánh của chiều đi.
- Một chiều thì bỏ hẳn ba trường `arr*` ở cuối bảng.
- Khi hành trình mới là khứ hồi, frontend bắt buộc chọn ít nhất 2 segment để thay.
- Chặng nối chuyến: `deptime` là giờ cất cánh của chặng đầu, `deptimedone` là giờ hạ cánh của chặng cuối trong cùng chiều.

Response:

```json
{
  "status": "success",
  "trace_code": "TRACE-CODE",
  "namelist": ["NGUYEN/VAN A MR"],
  "seg_new": [
    { "seg_no": 1, "flight_no": "VN417", "from": "ICN", "to": "HAN", "dep_date": "2027-01-12", "status": "HOLDING" }
  ],
  "new_price": { "penalty_total": 50000, "GRD_TOTAL": 103900 }
}
```

- `new_price.penalty_total`: phí đổi của hãng.
- `new_price.GRD_TOTAL`: phí chênh lệch.
- **Tổng phí đổi = `penalty_total` + `GRD_TOTAL`**, đơn vị KRW. Hai giá trị có thể là số hoặc chuỗi, nên đổi sang số trước khi cộng.
- `trace_code`: gửi cho admin để tra lại lần kiểm tra giá này.
- Thất bại: `status` khác `"success"`, lý do nằm ở `message`.

## 3. Vietjet (VJ)

### 3.1. Kiểm tra PNR: `POST /pre-change-vj-pnr`

PNR nằm trên query string, không gửi body:

```text
POST /pre-change-vj-pnr?pnr=ABC123
```

Response:

```json
{
  "pnr": "ABC123",
  "trips": [
    { "seg_no": 1, "flight_no": "VJ963", "origin": "ICN", "destination": "HAN", "departure_time": "2027-01-10 06:25", "arrival_time": "2027-01-10 09:30" },
    { "seg_no": 2, "flight_no": "VJ962", "origin": "HAN", "destination": "ICN", "departure_time": "2027-01-20 22:55", "arrival_time": "2027-01-21 05:05" }
  ],
  "passengers": [{ "full_name": "NGUYEN VAN A", "type": "ADULT" }]
}
```

Nếu `trips` rỗng thì coi như không tìm thấy hành trình.

### 3.2. Lấy giá đổi: `POST /change-vj-pnr`

`segdel` quyết định cách xử lý:

| `segdel` | Ý nghĩa | `arr_date`, `new_flight_arr_no` |
|---|---|---|
| `1` | Đổi chiều đi | `null` hoặc bỏ |
| `2` | Đổi chiều về | `null` hoặc bỏ |
| `99` | Đổi cả hai chiều | Bắt buộc |

Đổi cả hai chiều:

```json
{
  "pnr": "ABC123",
  "dep": "ICN",
  "arr": "HAN",
  "dep_date": "2027-01-12",
  "new_flight_no": "VJ963",
  "arr_date": "2027-01-22",
  "new_flight_arr_no": "VJ962",
  "segdel": 99
}
```

Chỉ đổi chiều về:

```json
{
  "pnr": "ABC123",
  "dep": "HAN",
  "arr": "ICN",
  "dep_date": "2027-01-22",
  "new_flight_no": "VJ962",
  "arr_date": null,
  "new_flight_arr_no": null,
  "segdel": 2
}
```

- `segdel` là số nguyên, không phải chuỗi.
- Khi đổi một chặng, `dep`, `arr`, `dep_date` và `new_flight_no` là của chuyến mới thay cho chặng đó. Vì vậy khi `segdel` là `2`, frontend gửi theo hướng bay chiều về.
- Số hiệu chuyến lấy từ `số_hiệu_máy_bay` trong kết quả tìm vé và phải có tiền tố `VJ`.
- PNR chỉ có một chặng thì không dùng `99`. Frontend chặn trường hợp này trước khi gọi.
- Request không có trường hạng vé, nên không thể chỉ định ECO hay DELUXE.

Response:

```json
{
  "success": true,
  "flow": "quote_two_legs",
  "pnr": "ABC123",
  "data": {
    "trips": [
      { "flight_no": "VJ963", "origin": "ICN", "destination": "HAN", "departure_time": "2027-01-12 06:25", "arrival_time": "2027-01-12 09:30" }
    ],
    "quotation": { "total_price_change": 75906 }
  }
}
```

- `data.trips`: hành trình mới.
- **Tổng phí đổi = `data.quotation.total_price_change`**. Giá trị có thể lẻ thập phân, frontend làm tròn và hiển thị theo KRW (`w`).
- Thất bại: `success` là `false`, lý do nằm ở `message` nếu có.

## 4. Sun PhuQuoc (SUN)

### 4.1. Kiểm tra PNR: `POST /spa/checkpnr`

```json
{ "pnr": "ABC123" }
```

Response:

```json
{
  "success": true,
  "trace_id": "TRACE-ID",
  "data": {
    "pnr": "ABC123",
    "currency": "KRW",
    "chieudi": [
      { "departure": "ICN", "arrival": "SGN", "flight_date": "2027-01-10", "carrier": "9G", "flight_number": 401, "booking_class": "T", "fare_basis": "TMESR0KE" }
    ],
    "chieuve": [],
    "passengers": [{ "type": "ADULT", "full_name": "NGUYEN VAN A" }]
  }
}
```

Nếu `success` là `false`, hoặc `chieudi` và `chieuve` đều rỗng, thì không thể đổi.

### 4.2. Lấy giá đổi: `POST /spa/change-pnr`

- `old_itinerary`: object chặng lấy nguyên từ `chieudi` hoặc `chieuve` ở bước 4.1.
- `new_itinerary`: object chặng lấy nguyên từ `chiều_đi.list_itinerary` hoặc `chiều_về.list_itinerary` của `/spa/check-ve-v3`.

```json
{
  "pnr": "ABC123",
  "old_itinerary": [
    { "departure": "ICN", "arrival": "SGN", "flight_date": "2027-01-10", "carrier": "9G", "flight_number": 401, "booking_class": "T", "fare_basis": "TMESR0KE" }
  ],
  "new_itinerary": [
    { "departure": "ICN", "arrival": "SGN", "flight_date": "2027-01-12", "carrier": "9G", "flight_number": 401, "booking_class": "T", "fare_basis": "TMESR0KE" }
  ]
}
```

Mỗi chặng bắt buộc có đủ 7 trường như ví dụ. `flight_number` là số nguyên, `fare_basis` không được rỗng. Trường thừa sẽ được API bỏ qua, nên cứ gửi nguyên object.

**Quy tắc ghép chặng**

- Mỗi mảng có 1 hoặc 2 chặng, hai mảng phải bằng nhau về số lượng.
- `new_itinerary[i]` thay cho `old_itinerary[i]`, nên thứ tự rất quan trọng.
- Sắp xếp chiều đi trước, chiều về sau, không theo thứ tự người dùng bấm chọn. Hàm `pairSunChangeSegments` trong `src/lib/sunpqChangeSelection.ts` đã xử lý việc này.
- Không cần gửi `trace_id`, API tự tra lại PNR.

Response:

```json
{
  "success": true,
  "trace_id": "TRACE-ID",
  "data": {
    "pnr_number": "ABC123",
    "currency": "KRW",
    "chenhlech_giagoc": 30000,
    "chenhlech_thuephi": 5000,
    "phi_doi_ve": 40000,
    "tong_giathaydoi": 75000,
    "pax_pricing": [
      { "type": "ADULT", "quantity": 1, "currency": "KRW", "old_base_fare": 120000, "new_base_fare": 150000, "chenhlech_giagoc": 30000, "chenhlech_thuephi": 5000, "phi_doi_ve": 40000, "tong_moi_khach": 75000 }
    ],
    "list_itinerary": []
  }
}
```

| Trường trong `data` | Ý nghĩa |
|---|---|
| `chenhlech_giagoc` | Chênh lệch giá vé gốc |
| `chenhlech_thuephi` | Chênh lệch thuế, phí |
| `phi_doi_ve` | Phí đổi vé |
| `tong_giathaydoi` | **Tổng khách phải trả thêm** |
| `pax_pricing` | Chi tiết theo từng loại khách |
| `list_itinerary` | Hành trình sau khi đổi |

## 5. Xử lý lỗi

Kiểm tra theo hai lớp, vì HTTP 200 vẫn có thể là thất bại:

1. **HTTP khác 2xx:** đọc `message`, sau đó `detail`. Với SUN đọc thêm `error`.
2. **HTTP 200:** kiểm tra `status` (VNA) hoặc `success` (VJ, SUN).

HTTP 422 là lỗi thiếu trường hoặc sai kiểu. Khi đó `detail` là **mảng**, không phải chuỗi:

```json
{
  "detail": [
    { "loc": ["body", "segdel"], "msg": "Field required", "type": "missing" }
  ]
}
```

Nếu mất kết nối hoặc quá thời gian khi đang lấy giá đổi, không tự động gửi lại. Hãy kiểm tra lại PNR trước. Điều này quan trọng nhất với SUN, vì API gọi bước rebook rồi mới reprice trên cổng của hãng.

## 6. Ví dụ gọi bằng TypeScript

```ts
const BASE_URL = 'https://apilive.hanvietair.com';

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((e: { msg: string }) => e.msg).join(', ')
      : data.detail;
    throw new Error(data.message || detail || data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

// VJ: đổi chặng 1 sang chuyến VJ963 ngày 12/01/2027
const current = await post<any>(`/pre-change-vj-pnr?pnr=${encodeURIComponent('ABC123')}`);
if (!current.trips?.length) throw new Error('Không tìm thấy hành trình');

const quote = await post<any>('/change-vj-pnr', {
  pnr: 'ABC123',
  dep: 'ICN',
  arr: 'HAN',
  dep_date: '2027-01-12',
  new_flight_no: 'VJ963',
  arr_date: null,
  new_flight_arr_no: null,
  segdel: 1,
});
if (!quote.success) throw new Error(quote.message || 'Không lấy được giá đổi');
console.log(quote.data.quotation.total_price_change);
```

## 7. Code liên quan trong dự án

| Hãng | Gọi API | Luồng xử lý | Giao diện |
|---|---|---|---|
| VNA | `src/services/changeTicketApi.ts` | `src/hooks/useChangeTicket.ts` | `src/components/change-ticket/` |
| VJ | `src/services/changeTicketVJApi.ts` | `src/hooks/useChangeTicketVJ.ts` | `src/components/change-ticket-vj/` |
| SUN | `src/services/sunpqService.ts` | `src/hooks/useChangeTicketSun.ts` | `src/components/change-ticket-sun/` |

Kiểu dữ liệu nằm trong `src/types/changeTicket.ts`, `changeTicketVJ.ts` và `changeTicketSun.ts`.
