type Props = {
  message: string;
  type?: "ok" | "error";
  onClose: () => void;
};

export default function Toast({ message, type = "ok", onClose }: Props) {
  return (
    <div
      className={
        "cr-toast " + (type === "ok" ? "cr-toast-ok" : "cr-toast-error")
      }
    >
      <div>{message}</div>
      <button onClick={onClose}>X</button>
    </div>
  );
}
