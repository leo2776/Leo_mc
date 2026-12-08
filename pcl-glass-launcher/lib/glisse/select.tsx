
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ForwardRefExoticComponent,
  type RefAttributes,
  type SelectHTMLAttributes,
} from "react";

import { useControllable } from "./internal/controllable";
import { cx } from "./internal/cx";


export interface SelectItem {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "defaultValue" | "onChange" | "multiple" | "size"> {
  items: SelectItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  style?: CSSProperties;
  /** Its height: `sm` 28, `md` 32 or `lg` 40 px. With none, its own, or the `size` of the Modal it's in. */
  size?: "sm" | "md" | "lg";
}

/**
 * A button of glass that shows one choice and pops up the rest, as a macOS
 * pop-up button. The list is the browser's own, so it's the system's on a
 * phone, and it labels and submits as a select.
 */
export const Select: ForwardRefExoticComponent<SelectProps & RefAttributes<HTMLSelectElement>> = /* @__PURE__ */ forwardRef<
  HTMLSelectElement,
  SelectProps
>(function Select({ items, value: controlled, defaultValue, onValueChange, size, className, style, ...props }, forwardedRef) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  useImperativeHandle(forwardedRef, () => selectRef.current!);

  const initial = defaultValue ?? items[0]?.value ?? "";
  const [value, setValue] = useControllable(controlled, initial, onValueChange);

  // A form's reset puts the browser's select back to its first option without
  // a word: it's put back to what it started as, and says so.
  const latest = useRef({ value, initial, setValue });
  latest.current = { value, initial, setValue };
  useEffect(() => {
    const select = selectRef.current!;
    const form = select.form;
    if (!form) return;
    const reset = () =>
      // Once the form has reset it.
      setTimeout(() => {
        const { value, initial, setValue } = latest.current;
        if (value !== initial) setValue(initial);
        select.value = initial;
      });
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, []);

  useEffect(() => {
    const popup=popupRef.current!;
    const syncOpen=()=>setOpen(popup.matches(":popover-open"));
    popup.addEventListener("toggle",syncOpen);
    return ()=>popup.removeEventListener("toggle",syncOpen);
  }, []);

  function showOptions() {
    const popup=popupRef.current!;
    if(popup.matches(":popover-open")) {popup.hidePopover();return;}
    positionOptions();
    popup.showPopover();
    setOpen(true);
  }

  function positionOptions() {
    const popup = popupRef.current!;
    const rect = triggerRef.current!.getBoundingClientRect();
    const edge = 8;
    const gap = 4;
    const below = Math.max(0, window.innerHeight - rect.bottom - edge - gap);
    const above = Math.max(0, rect.top - edge - gap);
    const opensAbove = below < 160 && above > below;
    const width = Math.min(Math.max(144, rect.width), window.innerWidth - edge * 2);
    popup.style.width = width + "px";
    popup.style.left = Math.max(edge, Math.min(rect.left, window.innerWidth - width - edge)) + "px";
    popup.style.maxHeight = Math.min(320, opensAbove ? above : below) + "px";
    popup.style.top = opensAbove ? "auto" : rect.bottom + gap + "px";
    popup.style.bottom = opensAbove ? window.innerHeight - rect.top + gap + "px" : "auto";
  }

  useLayoutEffect(() => {
    if(!open) return;
    const popup=popupRef.current!;
    const selected=popup.querySelector<HTMLElement>('[aria-selected="true"]:not(:disabled)');
    (selected || popup.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
    const reposition = (event: Event) => {
      if (event.target instanceof Node && popup.contains(event.target)) return;
      positionOptions();
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  },[open]);

  return (
    <span className={cx("picker-wrap", className)} style={style} data-size={size}>
      <select hidden tabIndex={-1} aria-hidden="true" ref={selectRef} value={value} onChange={(event) => setValue(event.target.value)} {...props}>
        {items.map((item) => (
          <option key={item.value} value={item.value} disabled={item.disabled}>
            {item.label}
          </option>
        ))}
      </select>
      <button ref={triggerRef} type="button" className="lg-picker-trigger" disabled={props.disabled}
        aria-label={props["aria-label"] || "選擇"} aria-haspopup="listbox" aria-expanded={open}
        onClick={showOptions} onKeyDown={e=>{if(e.key==="ArrowDown" && !open){e.preventDefault();showOptions();}}}>
        <span>{items.find(item=>item.value===value)?.label || "選擇"}</span><svg className="lg-picker-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 5 3 3 3-3"/></svg>
      </button>
      <div ref={popupRef} popover="auto" className="lg-picker-popup" role="listbox"
        aria-label={props["aria-label"] || "選擇"}
        onKeyDown={event=>{
          const options=[...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
          const current=options.indexOf(event.target as HTMLButtonElement);
          if(event.key==="Escape") {popupRef.current?.hidePopover();triggerRef.current?.focus();return;}
          const index=event.key==="ArrowDown"?current+1:event.key==="ArrowUp"?current-1:event.key==="Home"?0:event.key==="End"?options.length-1:null;
          if(index!==null && options.length){event.preventDefault();options[Math.max(0,Math.min(index,options.length-1))].focus();}
        }}>
        {open && items.map(item=><button type="button" key={item.value} role="option" disabled={item.disabled}
          aria-selected={item.value===value} onClick={()=>{setValue(item.value);popupRef.current?.hidePopover();triggerRef.current?.focus();}}>
          <span className="lg-picker-check" aria-hidden="true">{item.value===value && <svg viewBox="0 0 12 12"><path d="m2.5 6 2.3 2.3 4.7-4.5"/></svg>}</span>
          <span className="lg-picker-label">{item.label}</span>
        </button>)}
      </div>
    </span>
  );
});





