import { expect, test } from "vitest";
import { reservationWhatsApp, venueWhatsAppPhone } from "../../src/lib/reservation-whatsapp";

test.each([
  ["011 15-4111-2222", "5491141112222"], ["02622 15 123456", "5492622123456"],
  ["+54 9 261 555-1234", "5492615551234"], ["5492615551234", "5492615551234"],
  ["2615551234", "5492615551234"], ["+34 612 345 678", "34612345678"],
  ["0044 20 7946 0958", "442079460958"], ["", null], ["abc", null], ["123", null],
])("WhatsApp %s", (phone, expected) => expect(venueWhatsAppPhone(phone)).toBe(expected));

test("mensaje directo con plantilla y caracteres especiales", () => {
  const url = reservationWhatsApp("2615551234", "{nombre} & {cancha} {dia} {hora} {total}",
    { nombre: "José + Ana", cancha: "N° 1", dia: "hoy", hora: "12:00", total: "$200" }, "Confirmado");
  expect(new URL(url!).searchParams.get("text")).toBe("José + Ana & N° 1 hoy 12:00 $200\nConfirmado");
});
