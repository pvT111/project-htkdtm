import { roomData } from "../mocks/roomData";
import { formatCurrency } from "../utils/formatCurrency";

export default function RoomDetailPage() {
    const room = roomData;

    return (
        <main>
            <h1>{room.title}</h1>

            <p>{room.address}</p>

            <h2>
                {formatCurrency(room.price)}/tháng
            </h2>

            <p>Diện tích: {room.area} m²</p>

            <p>{room.description}</p>
        </main>
    );
}