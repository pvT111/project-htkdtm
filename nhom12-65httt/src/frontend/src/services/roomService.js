
import { fetchListingDetail } from "./listingService";

/**
 * Kiem tra dinh dang UUID cua phong tro.
 * @param {string} factId
 * @returns {boolean}
 */
export function isValidRoomId(factId) {
    if (typeof factId !== "string") {
        return false;
    }

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    return uuidPattern.test(factId);
}

/**
 * Lay thong tin chi tiet phong tro.
 * @param {string} factId
 * @returns {Promise<object>}
 */
export async function getRoomDetail(factId) {

    // Kiem tra ma phong truoc khi goi API
    if (!isValidRoomId(factId)) {
        throw new Error("Mã phòng trọ không hợp lệ");
    }

    try {
        // Su dung service co san cua nhom
        const room = await fetchListingDetail(factId);

        // Kiem tra du lieu Backend tra ve
        if (!room || !isValidRoomId(room.fact_id)) {
            throw new Error(
                "Dữ liệu phòng trọ không hợp lệ"
            );
        }

        // Kiem tra du lieu co dung phong yeu cau
        if (
            room.fact_id.toLowerCase() !==
            factId.toLowerCase()
        ) {
            throw new Error(
                "Dữ liệu trả về không đúng phòng yêu cầu"
            );
        }

        return room;

    } catch (error) {

        const status = error.response?.status;

        if (status === 404) {
            throw new Error(
                "Không tìm thấy phòng trọ"
            );
        }

        if (status === 400 || status === 422) {
            throw new Error(
                "Yêu cầu không hợp lệ"
            );
        }

        if (status === 401) {
            throw new Error(
                "Bạn cần đăng nhập"
            );
        }

        if (status === 403) {
            throw new Error(
                "Bạn không có quyền truy cập"
            );
        }

        if (status >= 500) {
            throw new Error(
                "Máy chủ đang gặp sự cố"
            );
        }

        if (
            error.code === "ECONNABORTED" ||
            error.code === "ETIMEDOUT"
        ) {
            throw new Error(
                "Yêu cầu quá thời gian chờ"
            );
        }

        if (error.code === "ERR_CANCELED") {
            throw error;
        }

        if (error.isAxiosError && !error.response) {
            throw new Error(
                "Không thể kết nối đến máy chủ"
            );
        }

        throw error;
    }
}
