import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import BookingForm from "../src/components/BookingForm.vue";

describe("BookingForm", () => {
  it("shows no errors before the first submit", () => {
    const w = mount(BookingForm, { props: { seatsLeft: 10 } });
    expect(w.findAll(".error")).toHaveLength(0);
  });

  it("shows an error and does not emit when the form is invalid", async () => {
    const w = mount(BookingForm, { props: { seatsLeft: 10 } });
    await w.find("input[name=seats]").setValue("9");
    await w.find("form").trigger("submit");
    expect(w.findAll(".error").map(e => e.text())).toEqual(["You can book at most 4 seats."]);
    expect(w.emitted("submit")).toBeUndefined();
  });

  it("emits only the seats, as a number: the API knows who is booking", async () => {
    const w = mount(BookingForm, { props: { seatsLeft: 10 } });
    expect(w.find("input[name=name]").exists()).toBe(false);
    await w.find("input[name=seats]").setValue("3");
    await w.find("form").trigger("submit");
    expect(w.emitted("submit")).toEqual([[{ seats: 3 }]]);
  });

  it("disables the button while pending", () => {
    const w = mount(BookingForm, { props: { seatsLeft: 10, pending: true } });
    expect(w.find("button").attributes("disabled")).toBeDefined();
    expect(w.find("button").text()).toBe("Booking...");
  });
});
