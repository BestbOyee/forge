import type { CatalogComponent } from "@/types/catalog";
import { range, spec, src } from "../data-helpers";

export const CONTROLLER_RECORDS: CatalogComponent[] = [
  {
    id: "arduino-uno-r3",
    name: "Arduino Uno Rev3",
    manufacturer: "Arduino",
    model: "A000066",
    category: "development-board",
    disciplines: ["electronics", "robotics", "environmental"],
    description:
      "A beginner-friendly 5 V development board based on the ATmega328P. It has a USB-B connector for programming, a barrel jack for 7–12 V input, and female headers for shields and jumper wires.",
    primaryFunction: "Run small control programs and read sensors or drive outputs with 5 V logic.",
    typicalApplications: [
      "Beginner robotics and sensor projects",
      "Environmental monitoring prototypes",
      "Learning embedded programming and wiring",
    ],
    specs: {
      electrical: {
        supplyVoltage: spec(5, "V", { note: "USB-B power or 5 V pin; regulator bypassed when powered on 5 V pin." }),
        externalInputVoltage: range(7, 12, "V", {
          note: "Recommended barrel-jack input. Absolute input limit is 6–20 V per datasheet.",
        }),
        logicVoltage: spec(5, "V"),
        digitalPins: 14,
        pwmPins: 6,
        analogPins: 6,
        i2cBuses: 1,
        spiBuses: 1,
        uartBuses: 1,
        maxCurrentPerIoPin: spec(20, "mA", { note: "Recommended DC current per I/O pin." }),
        regulatedOutputs: [
          {
            name: "3V3 pin",
            voltage: 3.3,
            maxCurrentMa: 50,
            note: "Datasheet lists 50 mA DC current on the 3.3 V pin.",
          },
        ],
      },
      compute: {
        processor: "ATmega328P",
        clockMhz: spec(16, "MHz"),
        flashKb: spec(32, "KB", { note: "0.5 KB used by the bootloader." }),
        sramKb: spec(2, "KB"),
      },
      communication: {
        protocols: ["I2C", "SPI", "UART", "PWM", "Digital", "Analog", "USB"],
        notes: ["14 digital I/O pins (6 can be PWM outputs) and 6 analog inputs."],
      },
      mechanical: {
        lengthMm: spec(68.6, "mm"),
        widthMm: spec(53.4, "mm"),
        massG: spec(25, "g"),
        mountingNote: "Four mounting holes; see Arduino mechanical drawing for exact hole positions.",
      },
    },
    operatingRequirements: [
      "Power from USB-B (5 V) or a 7–12 V DC source on the barrel jack.",
      "A 5 V source can be connected to the 5 V pin, bypassing the onboard regulator.",
      "USB-A to USB-B cable for programming.",
    ],
    compatibilityConstraints: [
      "5 V logic. A 3.3 V-only sensor input can be damaged by 5 V signals unless level-shifted.",
      "Each I/O pin is rated for 20 mA. Motors, servos, and high-current loads need an external driver and supply.",
      "Do not apply more than 5 V to the 5 V pin when powering from another source without protection.",
    ],
    requiredSupportingComponents: ["USB-A to USB-B cable", "Jumper wires"],
    resourceRequirements: {
      software: ["Arduino IDE"],
      tools: ["Computer with a USB port"],
      programmingLanguage: "C/C++ (Arduino)",
    },
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Arduino official product documentation and Uno Rev3 datasheet (A000066).",
    sources: [
      src(
        "arduino-uno-docs",
        "Arduino Uno Rev3 documentation",
        "Arduino",
        "https://docs.arduino.cc/hardware/uno-rev3",
        "official-documentation",
      ),
      src(
        "arduino-uno-datasheet",
        "Arduino Uno Rev3 datasheet (A000066)",
        "Arduino",
        "https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf",
        "manufacturer-datasheet",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Electrical, pin, memory, and dimension values entered from Arduino documentation and datasheet A000066.",
      "Current draw of the board itself is not specified in the datasheet and is left unknown.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["arduino uno", "uno r3", "uno rev3", "a000066"],
    tags: ["5v", "atmel", "microcontroller", "board"],
  },
  {
    id: "raspberry-pi-pico",
    name: "Raspberry Pi Pico",
    manufacturer: "Raspberry Pi",
    model: "Pico (RP2040)",
    category: "development-board",
    disciplines: ["electronics", "robotics", "environmental"],
    description:
      "A compact 3.3 V development board built on the RP2040 microcontroller. It accepts 1.8–5.5 V on VSYS or 5 V from micro-USB and provides a regulated 3V3 output for small external loads.",
    primaryFunction: "Run MicroPython or C/C++ control programs with 3.3 V GPIO logic.",
    typicalApplications: [
      "Small robots with 3.3 V sensors",
      "Portable environmental data loggers",
      "Learning MicroPython and embedded C/C++",
    ],
    specs: {
      electrical: {
        supplyVoltage: range(1.8, 5.5, "V", {
          note: "VSYS input range. VBUS from micro-USB is nominally 5 V.",
        }),
        logicVoltage: spec(3.3, "V"),
        logicTolerant5V: false,
        digitalPins: 26,
        pwmPins: 16,
        analogPins: 3,
        i2cBuses: 2,
        spiBuses: 2,
        uartBuses: 2,
        regulatedOutputs: [
          {
            name: "3V3(OUT) pin",
            voltage: 3.3,
            maxCurrentMa: 300,
            note: "Datasheet recommends keeping the external load below 300 mA.",
          },
        ],
      },
      compute: {
        processor: "RP2040 (dual ARM Cortex-M0+)",
        clockMhz: spec(133, "MHz"),
        flashKb: spec(2048, "KB", { note: "2 MB QSPI flash on the board." }),
        sramKb: spec(264, "KB"),
      },
      communication: {
        protocols: ["I2C", "SPI", "UART", "PWM", "Digital", "Analog", "USB"],
        notes: [
          "26 GPIO pins, including 3 analog-capable inputs (GPIO26–GPIO28).",
          "2 I2C, 2 SPI, and 2 UART controllers; 16 PWM channels.",
        ],
      },
      mechanical: {
        lengthMm: spec(51, "mm"),
        widthMm: spec(21, "mm"),
        mountingNote: "Castellated edges; see the Pico datasheet mechanical drawing.",
      },
    },
    operatingRequirements: [
      "Power VSYS with 1.8–5.5 V DC, or power from micro-USB (5 V VBUS).",
      "3.3 V GPIO logic.",
      "Micro-USB cable for programming and serial output.",
    ],
    compatibilityConstraints: [
      "GPIO is 3.3 V only and is not 5 V tolerant. Use level shifting or a voltage divider for 5 V signals.",
      "The 3V3(OUT) pin is recommended for loads below 300 mA. Motors, servos, and other high-current loads need a separate supply.",
      "Do not supply power through VSYS and USB at the same time without understanding the power OR-ing circuit.",
    ],
    requiredSupportingComponents: ["Micro-USB cable", "Jumper wires"],
    resourceRequirements: {
      software: ["Thonny (MicroPython)", "Raspberry Pi Pico C/C++ SDK"],
      tools: ["Computer with a USB port"],
      programmingLanguage: "MicroPython or C/C++",
    },
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Raspberry Pi Pico product page and RP2040-based Pico datasheet.",
    sources: [
      src(
        "pico-product",
        "Raspberry Pi Pico product page",
        "Raspberry Pi",
        "https://www.raspberrypi.com/products/raspberry-pi-pico/",
        "manufacturer-product-page",
      ),
      src(
        "pico-datasheet",
        "Raspberry Pi Pico Datasheet",
        "Raspberry Pi",
        "https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf",
        "manufacturer-datasheet",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Supply range, 3.3 V GPIO, 3V3 output recommendation, pin functions, memory, and dimensions are from the Pico datasheet and product page.",
      "Board current consumption varies with program and is not entered.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["pico", "rp2040", "raspberry pi pico"],
    tags: ["3.3v", "rp2040", "microcontroller", "board"],
  },
  {
    id: "esp32-devkitc-v4",
    name: "ESP32-DevKitC V4",
    manufacturer: "Espressif",
    model: "ESP32-DevKitC V4",
    category: "development-board",
    disciplines: ["electronics", "robotics", "environmental"],
    description:
      "An Espressif development board for the ESP32-WROOM-32 module with Wi-Fi and Bluetooth. It has a micro-USB port and 5 V / 3V3 power pins, with 3.3 V logic.",
    primaryFunction: "Run connected control and sensing programs with built-in Wi-Fi and Bluetooth.",
    typicalApplications: [
      "Wireless environmental monitoring",
      "Connected robot controllers",
      "IoT prototypes with a phone or laptop dashboard",
    ],
    specs: {
      electrical: {
        supplyVoltage: range(3.3, 5, "V", {
          note: "Provide power through exactly one of: micro-USB, 5 V pin, or 3V3 pin. The options are mutually exclusive.",
        }),
        logicVoltage: spec(3.3, "V"),
      },
      communication: {
        protocols: ["I2C", "SPI", "UART", "PWM", "Digital", "Analog", "USB", "WiFi", "Bluetooth"],
        notes: [
          "Wi-Fi and Bluetooth come from the ESP32-WROOM-32 module.",
          "GPIO availability depends on the module variant and strapping pins; see Espressif documentation.",
        ],
      },
    },
    operatingRequirements: [
      "Power through exactly one of micro-USB, the 5 V pin, or the 3V3 pin.",
      "3.3 V logic signals.",
      "Espressif ESP-IDF toolchain for programming; micro-USB cable.",
    ],
    compatibilityConstraints: [
      "GPIO is 3.3 V; do not apply 5 V signals without level shifting.",
      "Powering through more than one supply input at the same time can damage the board or supply.",
      "Some GPIO pins are input-only or used by flash/strapping; check pin allocation before wiring.",
    ],
    requiredSupportingComponents: ["Micro-USB cable", "Jumper wires"],
    resourceRequirements: {
      software: ["ESP-IDF"],
      tools: ["Computer with a USB port"],
      programmingLanguage: "C/C++ (ESP-IDF)",
    },
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Espressif ESP32-DevKitC V4 user guide and product documentation.",
    sources: [
      src(
        "esp32-devkitc-guide",
        "ESP32-DevKitC V4 user guide",
        "Espressif Systems",
        "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html",
        "official-documentation",
      ),
      src(
        "esp32-devkitc-product",
        "ESP32-DevKitC V4 product page",
        "Espressif Systems",
        "https://www.espressif.com/en/products/devkits/esp32-devkitc",
        "manufacturer-product-page",
      ),
    ],
    verificationStatus: "partially-verified",
    verificationNotes: [
      "Power options (micro-USB, 5 V pin, or 3V3 pin, mutually exclusive) and Wi-Fi/Bluetooth are from Espressif documentation.",
      "GPIO count, current draw, PWM/analog pin counts, board dimensions, and software workflow beyond ESP-IDF have not been entered.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["esp32", "esp32 devkit", "devkitc", "esp32-wroom-32"],
    tags: ["3.3v", "wifi", "bluetooth", "microcontroller", "board"],
  },
];
