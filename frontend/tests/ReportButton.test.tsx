import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import ReportButton from "@/components/ReportButton";
import { makeUser } from "./helpers";

const post = vi.fn();
let auth: { user: ReturnType<typeof makeUser> | null };

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { post: (...args: unknown[]) => post(...args) } };
});
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));

const reason = "This resource links to a page that is not about the topic.";

beforeEach(() => {
  post.mockReset();
  auth = { user: makeUser() };
});

describe("ReportButton", () => {
  it("is not shown to visitors", () => {
    auth = { user: null };
    const { container } = render(<ReportButton targetType="RESOURCE" targetId="r1" subject="this resource" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names what is being reported for screen readers", () => {
    render(<ReportButton targetType="RESOURCE" targetId="r1" subject="this resource" />);
    expect(screen.getByRole("button", { name: "Report this resource" })).toBeInTheDocument();
  });

  it("will not send a reason shorter than ten characters", async () => {
    render(<ReportButton targetType="RESOURCE" targetId="r1" subject="this resource" />);
    await userEvent.click(screen.getByRole("button", { name: "Report this resource" }));
    await userEvent.type(screen.getByLabelText("What is wrong with this resource?"), "bad");
    expect(screen.getByRole("button", { name: "Send report" })).toBeDisabled();
  });

  it("sends the report with the target and a trimmed reason, then thanks the person", async () => {
    post.mockResolvedValueOnce({ data: {} });
    render(<ReportButton targetType="MENTOR" targetId="m1" subject="Priya Sharma" />);
    await userEvent.click(screen.getByRole("button", { name: "Report Priya Sharma" }));
    await userEvent.type(screen.getByLabelText("What is wrong with Priya Sharma?"), `  ${reason}  `);
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(post).toHaveBeenCalledWith("/reports", { targetType: "MENTOR", targetId: "m1", reason });
    expect(await screen.findByRole("status")).toHaveTextContent(/thanks/i);
  });

  it("shows the server's reason when the report is refused (for example a duplicate)", async () => {
    const config = { headers: {} } as InternalAxiosRequestConfig;
    post.mockRejectedValueOnce(new AxiosError("x", "ERR_BAD_REQUEST", config, {}, { status: 409, statusText: "", headers: {}, config, data: { error: { message: "You already have an open report about this" } } }));
    render(<ReportButton targetType="RESOURCE" targetId="r1" subject="this resource" />);
    await userEvent.click(screen.getByRole("button", { name: "Report this resource" }));
    await userEvent.type(screen.getByLabelText("What is wrong with this resource?"), reason);
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You already have an open report about this");
    // The form stays open so nothing typed is lost.
    expect(screen.getByLabelText("What is wrong with this resource?")).toHaveValue(reason);
  });

  it("Cancel closes the form without sending", async () => {
    render(<ReportButton targetType="RESOURCE" targetId="r1" subject="this resource" />);
    await userEvent.click(screen.getByRole("button", { name: "Report this resource" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Report this resource" })).toBeInTheDocument();
  });
});
