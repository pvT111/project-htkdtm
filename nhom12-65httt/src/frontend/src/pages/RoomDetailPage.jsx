
import { useEffect, useState } from "react";
import { getRoomDetail } from "../services/roomService";

export default function RoomDetailPage({ factId }) {
    const [room, setRoom] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        async function loadRoom() {
            setLoading(true);
            setError("");
            setRoom(null);

            try {
                const data = await getRoomDetail(factId);

                if (active) {
                    setRoom(data);
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.message || "Không thể tải phòng trọ"
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadRoom();

        return () => {
            active = false;
        };
    }, [factId]);

    if (loading) {
        return <p>Đang tải thông tin phòng trọ...</p>;
    }

    if (error) {
        return <p role="alert">{error}</p>;
    }

    if (!room) {
        return <p>Không tìm thấy phòng trọ</p>;
    }

    return (
        <main className="room-detail-page">
            <h1>{room.title}</h1>

            <section className="room-section">
                <h2>Mô tả phòng trọ</h2>

                <p>
                    {room.description || "Chưa có mô tả"}
                </p>
            </section>
        </main>
    );
}
